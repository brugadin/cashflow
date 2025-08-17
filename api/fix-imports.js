#!/usr/bin/env node

/**
 * Post-build script to fix import paths in compiled Azure Functions
 * This addresses the issue where TypeScript compilation creates nested directory structures
 * due to rootDir being set to "../" to include the shared folder.
 */

const fs = require('fs');
const path = require('path');

function fixFunctionImports() {
    const functionsToFix = [
        { src: 'api/chat/index.js', dest: 'chat/index.js' },
        // Add other functions here as needed
    ];

    for (const func of functionsToFix) {
        const srcPath = path.join(__dirname, func.src);
        const destPath = path.join(__dirname, func.dest);

        if (fs.existsSync(srcPath)) {
            console.log(`Copying ${func.src} -> ${func.dest}`);
            
            // Ensure destination directory exists
            const destDir = path.dirname(destPath);
            if (!fs.existsSync(destDir)) {
                fs.mkdirSync(destDir, { recursive: true });
            }
            
            // Copy the correctly compiled file
            fs.copyFileSync(srcPath, destPath);
            console.log(`✅ Fixed imports for ${func.dest}`);
        } else {
            console.log(`⚠️  Source file ${func.src} not found`);
        }
    }

    // Clean up nested api directory
    const nestedApiDir = path.join(__dirname, 'api');
    if (fs.existsSync(nestedApiDir)) {
        console.log('Cleaning up nested api directory...');
        fs.rmSync(nestedApiDir, { recursive: true, force: true });
        console.log('✅ Cleanup complete');
    }
}

if (require.main === module) {
    fixFunctionImports();
}

module.exports = { fixFunctionImports };
