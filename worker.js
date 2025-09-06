// Web Worker for image compression
self.onmessage = function(e) {
    const { imageData, quality, maxWidth, maxHeight, index } = e.data;
    
    try {
        const result = compressImageInWorker(imageData, quality, maxWidth, maxHeight);
        self.postMessage({
            success: true,
            result: result,
            index: index
        });
    } catch (error) {
        self.postMessage({
            success: false,
            error: error.message,
            index: index
        });
    }
};

function compressImageInWorker(imageData, quality, maxWidth, maxHeight) {
    // Create canvas in worker
    const canvas = new OffscreenCanvas(imageData.width, imageData.height);
    const ctx = canvas.getContext('2d');
    
    // Calculate new dimensions
    const { width, height } = calculateNewSize(
        imageData.width, 
        imageData.height, 
        maxWidth, 
        maxHeight
    );
    
    // Resize canvas
    canvas.width = width;
    canvas.height = height;
    
    // Draw image
    const img = new Image();
    img.src = imageData.src;
    
    // Since we can't use Image in worker directly, we'll need to handle this differently
    // For now, we'll return the compression parameters and let the main thread handle it
    return {
        width: width,
        height: height,
        quality: quality,
        format: imageData.format,
        originalSize: imageData.size
    };
}

function calculateNewSize(originalWidth, originalHeight, maxWidth, maxHeight) {
    let width = originalWidth;
    let height = originalHeight;
    
    if (maxWidth > 0 && width > maxWidth) {
        height = (height * maxWidth) / width;
        width = maxWidth;
    }
    
    if (maxHeight > 0 && height > maxHeight) {
        width = (width * maxHeight) / height;
        height = maxHeight;
    }
    
    return {
        width: Math.round(width),
        height: Math.round(height)
    };
}

function getImageFormat(filename) {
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