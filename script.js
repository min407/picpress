class ImageCompressor {
    constructor() {
        this.images = [];
        this.compressedImages = [];
        this.workers = [];
        this.workerCount = navigator.hardwareConcurrency || 4;
        this.init();
    }

    init() {
        this.setupEventListeners();
        this.setupSliders();
    }

    setupEventListeners() {
        const uploadArea = document.getElementById('uploadArea');
        const fileInput = document.getElementById('fileInput');
        const compressBtn = document.getElementById('compressBtn');
        const clearBtn = document.getElementById('clearBtn');
        const downloadAllBtn = document.getElementById('downloadAllBtn');

        // 文件上传事件
        uploadArea.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', (e) => this.handleFileSelect(e));

        // 拖拽事件
        uploadArea.addEventListener('dragover', (e) => this.handleDragOver(e));
        uploadArea.addEventListener('dragleave', (e) => this.handleDragLeave(e));
        uploadArea.addEventListener('drop', (e) => this.handleDrop(e));

        // 按钮事件
        compressBtn.addEventListener('click', () => this.compressAllImages());
        clearBtn.addEventListener('click', () => this.clearAll());
        downloadAllBtn.addEventListener('click', () => this.downloadAllAsZip());
    }

    setupSliders() {
        const qualitySlider = document.getElementById('qualitySlider');
        const maxWidthSlider = document.getElementById('maxWidthSlider');
        const maxHeightSlider = document.getElementById('maxHeightSlider');
        const targetFormat = document.getElementById('targetFormat');
        const qualityValue = document.getElementById('qualityValue');
        const maxWidthValue = document.getElementById('maxWidthValue');
        const maxHeightValue = document.getElementById('maxHeightValue');

        qualitySlider.addEventListener('input', (e) => {
            qualityValue.textContent = e.target.value;
            this.updateFormatEstimate();
        });

        maxWidthSlider.addEventListener('input', (e) => {
            maxWidthValue.textContent = e.target.value;
            this.updateFormatEstimate();
        });

        maxHeightSlider.addEventListener('input', (e) => {
            maxHeightValue.textContent = e.target.value;
            this.updateFormatEstimate();
        });

        targetFormat.addEventListener('change', (e) => {
            this.updateFormatEstimate();
            this.updateSelectedFormatDisplay();
        });
    }

    handleDragOver(e) {
        e.preventDefault();
        e.currentTarget.classList.add('drag-over');
    }

    handleDragLeave(e) {
        e.preventDefault();
        e.currentTarget.classList.remove('drag-over');
    }

    handleDrop(e) {
        e.preventDefault();
        e.currentTarget.classList.remove('drag-over');
        const files = Array.from(e.dataTransfer.files);
        this.processFiles(files);
    }

    handleFileSelect(e) {
        const files = Array.from(e.target.files);
        this.processFiles(files);
    }

    processFiles(files) {
        const imageFiles = files.filter(file => file.type.startsWith('image/'));
        
        if (imageFiles.length === 0) {
            this.showError('请选择有效的图片文件');
            return;
        }

        imageFiles.forEach(file => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    this.images.push({
                        file: file,
                        img: img,
                        src: e.target.result,
                        name: file.name,
                        size: file.size,
                        width: img.width,
                        height: img.height
                    });
                    this.updateUI();
                };
                img.src = e.target.result;
            };
            reader.readAsDataURL(file);
        });

        document.getElementById('controls').classList.add('active');
        this.updateFormatEstimate();
    }

    async compressImage(imageData, quality, maxWidth, maxHeight, targetFormat = 'original') {
        return new Promise((resolve, reject) => {
            try {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');

                // 计算新的尺寸
                let { width, height } = this.calculateNewSize(
                    imageData.width, 
                    imageData.height, 
                    maxWidth, 
                    maxHeight
                );

                canvas.width = width;
                canvas.height = height;

                // 绘制图片到 canvas
                ctx.drawImage(imageData.img, 0, 0, width, height);

                // 获取目标格式
                const format = this.getTargetFormat(imageData.name, targetFormat);
                
                // 逐步降低质量直到文件变小
                this.compressWithProgressiveQuality(canvas, format, quality, imageData, width, height)
                    .then(resolve)
                    .catch(reject);
            } catch (error) {
                reject(error);
            }
        });
    }

    async compressWithProgressiveQuality(canvas, format, initialQuality, imageData, width, height) {
        return new Promise((resolve, reject) => {
            let currentQuality = initialQuality;
            let attempts = 0;
            const maxAttempts = 10;
            const qualityStep = 0.15;

            const tryCompress = () => {
                canvas.toBlob((blob) => {
                    if (!blob) {
                        reject(new Error('压缩失败'));
                        return;
                    }

                    // 检查是否比原文件小
                    if (blob.size < imageData.size) {
                        // 成功压缩
                        resolve({
                            blob: blob,
                            url: URL.createObjectURL(blob),
                            size: blob.size,
                            width: width,
                            height: height,
                            format: format,
                            quality: currentQuality,
                            originalName: imageData.name
                        });
                        return;
                    }

                    // 如果还是太大，继续降低质量
                    attempts++;
                    if (attempts >= maxAttempts || currentQuality <= 0.1) {
                        // 如果所有尝试都失败，使用最低质量
                        if (currentQuality > 0.1) {
                            currentQuality = 0.1;
                            tryCompress();
                            return;
                        }
                        
                        // 如果还是不行，使用原始文件但显示警告
                        resolve({
                            blob: imageData.file,
                            url: imageData.src,
                            size: imageData.size,
                            width: imageData.width,
                            height: imageData.height,
                            format: format,
                            quality: 1.0,
                            originalName: imageData.name,
                            notCompressed: true,
                            warning: '无法压缩到更小尺寸'
                        });
                        return;
                    }

                    // 降低质量重试
                    currentQuality = Math.max(0.1, currentQuality - qualityStep);
                    tryCompress();
                }, format, currentQuality);
            };

            tryCompress();
        });
    }

    calculateNewSize(originalWidth, originalHeight, maxWidth, maxHeight) {
        let width = originalWidth;
        let height = originalHeight;

        // 如果设置了最大宽度
        if (maxWidth > 0 && width > maxWidth) {
            height = (height * maxWidth) / width;
            width = maxWidth;
        }

        // 如果设置了最大高度
        if (maxHeight > 0 && height > maxHeight) {
            width = (width * maxHeight) / height;
            height = maxHeight;
        }

        return {
            width: Math.round(width),
            height: Math.round(height)
        };
    }

    getImageFormat(filename) {
        const extension = filename.split('.').pop().toLowerCase();
        switch (extension) {
            case 'jpg':
            case 'jpeg':
                return 'image/jpeg';
            case 'png':
                return 'image/png';
            case 'webp':
                return 'image/webp';
            case 'avif':
                return 'image/avif';
            default:
                return 'image/jpeg';
        }
    }

    getTargetFormat(filename, targetFormat) {
        if (targetFormat === 'original') {
            return this.getImageFormat(filename);
        }
        return targetFormat;
    }

    updateFormatEstimate() {
        if (this.images.length === 0) return;
        
        const targetFormat = document.getElementById('targetFormat').value;
        const quality = parseFloat(document.getElementById('qualitySlider').value);
        const maxWidth = parseInt(document.getElementById('maxWidthSlider').value);
        const maxHeight = parseInt(document.getElementById('maxHeightSlider').value);
        const estimateDiv = document.getElementById('formatEstimate');
        
        // 计算平均压缩率预估
        let totalOriginalSize = 0;
        let totalEstimatedSize = 0;
        
        this.images.forEach(imageData => {
            totalOriginalSize += imageData.size;
            
            // 计算新尺寸
            const { width, height } = this.calculateNewSize(
                imageData.width, 
                imageData.height, 
                maxWidth, 
                maxHeight
            );
            
            // 计算尺寸压缩比例
            const sizeRatio = (width * height) / (imageData.width * imageData.height);
            
            // 根据格式和质量预估压缩率
            let formatEfficiency = 1.0;
            switch (targetFormat) {
                case 'image/jpeg':
                    formatEfficiency = 0.7 + (quality * 0.2); // JPEG 压缩效率高
                    break;
                case 'image/png':
                    formatEfficiency = 0.8 + (quality * 0.15); // PNG 对复杂图片压缩效率较低
                    break;
                case 'image/webp':
                    formatEfficiency = 0.6 + (quality * 0.25); // WebP 压缩效率最高
                    break;
                case 'image/avif':
                    formatEfficiency = 0.5 + (quality * 0.3); // AVIF 压缩效率最高
                    break;
                default:
                    const originalFormat = this.getImageFormat(imageData.name);
                    if (originalFormat === 'image/png') {
                        formatEfficiency = 0.8 + (quality * 0.15);
                    } else {
                        formatEfficiency = 0.7 + (quality * 0.2);
                    }
            }
            
            // 预估压缩后大小
            const estimatedSize = imageData.size * sizeRatio * formatEfficiency;
            totalEstimatedSize += estimatedSize;
        });
        
        // 显示预估信息
        const avgCompressionRatio = ((totalOriginalSize - totalEstimatedSize) / totalOriginalSize * 100).toFixed(1);
        const formatName = targetFormat === 'original' ? '原格式' : targetFormat.split('/')[1].toUpperCase();
        
        estimateDiv.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <span>💾 预估大小: <strong>${this.formatFileSize(totalEstimatedSize)}</strong></span>
                <span style="color: var(--success-color); font-weight: 600;">📉 节省 ${avgCompressionRatio}%</span>
            </div>
            <div style="font-size: 0.8rem; margin-top: 4px; opacity: 0.8;">
                📊 ${formatName} | 质量 ${(quality * 100).toFixed(0)}% | 最大尺寸 ${maxWidth}×${maxHeight}
            </div>
        `;
        estimateDiv.style.display = 'block';
        this.updateSelectedFormatDisplay();
    }

    updateSelectedFormatDisplay() {
        const targetFormat = document.getElementById('targetFormat').value;
        const displayDiv = document.getElementById('selectedFormatDisplay');
        const infoDiv = document.getElementById('selectedFormatInfo');
        
        if (targetFormat === 'original') {
            displayDiv.style.display = 'none';
            return;
        }
        
        displayDiv.style.display = 'block';
        
        const formatInfo = {
            'image/jpeg': {
                name: 'JPEG',
                description: '最适合照片和日常图片',
                advantages: ['文件最小', '所有设备都支持', '适合分享和存储'],
                bestFor: '照片、风景图片、人物图片'
            },
            'image/png': {
                name: 'PNG',
                description: '保持原图质量，适合重要图片',
                advantages: ['质量不损失', '支持透明背景', '文字清晰'],
                bestFor: '截图、图标、文字图片、需要透明背景'
            },
            'image/webp': {
                name: 'WebP',
                description: '现代网页格式，又小又清晰',
                advantages: ['比JPEG小25%', '质量更好', '网页加载更快'],
                bestFor: '网页图片、现代浏览器、需要平衡质量和大小'
            },
            'image/avif': {
                name: 'AVIF',
                description: '最新的超级压缩格式',
                advantages: ['比JPEG小50%', '质量最好', '未来趋势'],
                bestFor: '追求最小文件、最新设备、高质量需求'
            }
        };
        
        const info = formatInfo[targetFormat];
        if (info) {
            infoDiv.innerHTML = `
                <div style="font-weight: 600; color: var(--primary-color);">${info.name}</div>
                <div style="margin: 4px 0; color: var(--text-secondary);">${info.description}</div>
                <div style="font-size: 0.8rem; opacity: 0.9;">
                    <div style="margin-bottom: 2px;"><strong>✨ 优点:</strong> ${info.advantages.join('、')}</div>
                    <div><strong>🎯 最适合:</strong> ${info.bestFor}</div>
                </div>
            `;
        }
    }

    async compressAllImages() {
        if (this.images.length === 0) {
            this.showError('请先选择图片');
            return;
        }

        const quality = parseFloat(document.getElementById('qualitySlider').value);
        const maxWidth = parseInt(document.getElementById('maxWidthSlider').value);
        const maxHeight = parseInt(document.getElementById('maxHeightSlider').value);
        const targetFormat = document.getElementById('targetFormat').value;

        const compressBtn = document.getElementById('compressBtn');
        const progressContainer = document.getElementById('progressContainer');
        const progressBar = document.getElementById('progressBar');

        compressBtn.disabled = true;
        progressContainer.style.display = 'block';

        this.compressedImages = [];

        try {
            // 使用 Web Worker 并行处理
            await this.compressWithWorkers(quality, maxWidth, maxHeight, targetFormat);
            
            this.updateUI();
            this.showSuccess('压缩完成！');
            document.getElementById('downloadAllBtn').style.display = 'inline-flex';
        } catch (error) {
            this.showError('压缩过程中出现错误：' + error.message);
        } finally {
            compressBtn.disabled = false;
            setTimeout(() => {
                progressContainer.style.display = 'none';
                progressBar.style.width = '0%';
            }, 1000);
        }
    }

    async compressWithWorkers(quality, maxWidth, maxHeight, targetFormat) {
        return new Promise((resolve, reject) => {
            let completed = 0;
            const total = this.images.length;
            const results = new Array(total);

            // 为每张图片创建一个 Worker
            this.images.forEach((imageData, index) => {
                // Worker 只能计算参数，实际压缩还是需要在主线程进行
                this.compressImage(imageData, quality, maxWidth, maxHeight, targetFormat)
                    .then(compressed => {
                        results[index] = {
                            original: imageData,
                            compressed: compressed
                        };
                        
                        completed++;
                        const progress = (completed / total) * 100;
                        document.getElementById('progressBar').style.width = `${progress}%`;
                        
                        if (completed === total) {
                            this.compressedImages = results;
                            resolve();
                        }
                    })
                    .catch(error => {
                        reject(error);
                    });
            });
        });
    }

    updateUI() {
        const imageGrid = document.getElementById('imageGrid');
        imageGrid.innerHTML = '';

        const imagesToShow = this.compressedImages.length > 0 ? this.compressedImages : this.images.map(img => ({ original: img }));

        imagesToShow.forEach((imageData, index) => {
            const card = this.createImageCard(imageData, index);
            // 添加动画类
            card.classList.add('fade-in', 'scale-in');
            imageGrid.appendChild(card);
        });
    }

    createImageCard(imageData, index) {
        const card = document.createElement('div');
        card.className = 'image-card';

        const original = imageData.original;
        const compressed = imageData.compressed;

        const compressionRatio = compressed ? 
            ((original.size - compressed.size) / original.size * 100).toFixed(1) : 0;
        
        // 检查是否实际压缩了
        const isCompressed = compressed && !compressed.notCompressed && compressed.size < original.size;
        
        // 显示压缩状态
        let compressionStatus = '';
        if (compressed) {
            if (compressed.notCompressed) {
                compressionStatus = compressed.warning || '无法压缩到更小尺寸';
            } else if (compressed.size >= original.size) {
                compressionStatus = '压缩失败';
            } else {
                compressionStatus = '压缩成功';
            }
        }

        card.innerHTML = `
            <div class="image-preview">
                <div class="preview-item">
                    <h4>原始图片</h4>
                    <img src="${original.src}" alt="原始图片" class="preview-image">
                    <div class="image-info">
                        <div class="image-info-row">
                            <span>尺寸:</span>
                            <span>${original.width} × ${original.height}</span>
                        </div>
                        <div class="image-info-row">
                            <span>大小:</span>
                            <span>${this.formatFileSize(original.size)}</span>
                        </div>
                    </div>
                </div>
                ${compressed ? `
                <div class="preview-item">
                    <h4>压缩后</h4>
                    <img src="${compressed.url}" alt="压缩后" class="preview-image">
                    <div class="image-info">
                        <div class="image-info-row">
                            <span>尺寸:</span>
                            <span>${compressed.width} × ${compressed.height}</span>
                        </div>
                        <div class="image-info-row">
                            <span>大小:</span>
                            <span>${this.formatFileSize(compressed.size)}</span>
                        </div>
                        <div class="image-info-row">
                            <span>压缩率:</span>
                            <span class="compression-ratio ${isCompressed ? '' : 'warning'}">${compressionRatio}%${compressed && compressed.notCompressed ? ' (未压缩)' : ''}</span>
                        </div>
                        ${compressed ? `
                        <div class="image-info-row">
                            <span>状态:</span>
                            <span class="${isCompressed ? 'success' : 'warning'}">${compressionStatus}</span>
                        </div>
                        ` : ''}
                    </div>
                </div>
                ` : `
                <div class="preview-item">
                    <h4>等待压缩</h4>
                    <div class="preview-image" style="display: flex; align-items: center; justify-content: center; background: var(--bg-tertiary);">
                        <span style="color: var(--text-secondary);">📷</span>
                    </div>
                </div>
                `}
            </div>
            ${compressed ? `
            <div class="button-group">
                <button class="btn btn-primary" onclick="imageCompressor.downloadImage(${index})">
                    💾 下载图片
                </button>
            </div>
            ` : ''}
        `;

        return card;
    }

    formatFileSize(bytes) {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    downloadImage(index) {
        if (!this.compressedImages[index]) {
            this.showError('图片数据不存在');
            return;
        }
        
        const compressed = this.compressedImages[index].compressed;
        const original = this.compressedImages[index].original;
        
        if (!compressed || !compressed.url) {
            this.showError('压缩图片数据不完整');
            return;
        }
        
        // 根据目标格式生成文件名
        const targetFormat = document.getElementById('targetFormat').value;
        let fileName = original.name;
        
        if (targetFormat !== 'original') {
            const extension = targetFormat.split('/')[1];
            const nameWithoutExt = fileName.split('.').slice(0, -1).join('.');
            fileName = `${nameWithoutExt}.${extension}`;
        }
        
        const link = document.createElement('a');
        link.href = compressed.url;
        link.download = `compressed_${fileName}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    async downloadAllAsZip() {
        if (this.compressedImages.length === 0) {
            this.showError('没有可下载的压缩图片');
            return;
        }

        if (typeof JSZip === 'undefined') {
            this.showError('JSZip 库未加载，无法生成 ZIP 文件');
            return;
        }

        const zip = new JSZip();
        const targetFormat = document.getElementById('targetFormat').value;
        
        try {
            for (let i = 0; i < this.compressedImages.length; i++) {
                const imageData = this.compressedImages[i];
                
                if (!imageData || !imageData.compressed || !imageData.original) {
                    console.warn(`图片 ${i} 数据不完整，跳过`);
                    continue;
                }
                
                const compressed = imageData.compressed;
                const original = imageData.original;
                
                if (!compressed.url) {
                    console.warn(`图片 ${i} 压缩数据不完整，跳过`);
                    continue;
                }
                
                // 根据目标格式生成文件名
                let fileName = original.name;
                if (targetFormat !== 'original') {
                    const extension = targetFormat.split('/')[1];
                    const nameWithoutExt = fileName.split('.').slice(0, -1).join('.');
                    fileName = `${nameWithoutExt}.${extension}`;
                }
                
                const response = await fetch(compressed.url);
                const blob = await response.blob();
                zip.file(`compressed_${fileName}`, blob);
            }

            const content = await zip.generateAsync({ type: 'blob' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(content);
            link.download = `compressed_images_${new Date().getTime()}.zip`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            this.showSuccess('ZIP 文件已生成并开始下载');
        } catch (error) {
            console.error('ZIP 生成错误:', error);
            this.showError('生成 ZIP 文件时出现错误：' + error.message);
        }
    }

    clearAll() {
        this.images = [];
        this.compressedImages = [];
        document.getElementById('imageGrid').innerHTML = '';
        document.getElementById('controls').classList.remove('active');
        document.getElementById('downloadAllBtn').style.display = 'none';
        document.getElementById('fileInput').value = '';
    }

    showError(message) {
        this.showMessage(message, 'error');
    }

    showSuccess(message) {
        this.showMessage(message, 'success');
    }

    showMessage(message, type) {
        const existingMessage = document.querySelector('.error-message, .success-message');
        if (existingMessage) {
            existingMessage.remove();
        }

        const messageDiv = document.createElement('div');
        messageDiv.className = type === 'error' ? 'error-message' : 'success-message';
        if (type === 'success') {
            messageDiv.classList.add('success-message');
        }
        messageDiv.textContent = message;

        const container = document.querySelector('.container');
        container.insertBefore(messageDiv, container.firstChild);

        setTimeout(() => {
            messageDiv.style.opacity = '0';
            setTimeout(() => {
                messageDiv.remove();
            }, 300);
        }, 5000);
    }
}

// 初始化应用
const imageCompressor = new ImageCompressor();