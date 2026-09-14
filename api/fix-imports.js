#!/usr/bin/env node

/**
 * Post-build script to fix import paths in compiled Azure Functions
 * This addresses the issue where TypeScript compilation creates nested directory structures
 * due to rootDir being set to "../" to include the shared folder.
 */

const fs = require('fs');
const path = require('path');

function fixFunctionImports() {
    const compiledApiDir = path.join(__dirname, 'api');
    if (!fs.existsSync(compiledApiDir)) {
        throw new Error(`Compiled API directory ${compiledApiDir} not found`);
    }

    const functionDirectories = fs.readdirSync(__dirname, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(__dirname, entry.name, 'function.json')))
        .map((entry) => entry.name);

    for (const functionDirectory of functionDirectories) {
        const compiledEntryPoint = path.join(compiledApiDir, functionDirectory, 'index.js');
        if (!fs.existsSync(compiledEntryPoint)) {
            throw new Error(`Required compiled function api/${functionDirectory}/index.js not found`);
        }
    }

    console.log(`Copying ${functionDirectories.length} compiled functions and shared modules...`);
    fs.cpSync(compiledApiDir, __dirname, { recursive: true, force: true });

    console.log('Cleaning up nested api directory...');
    fs.rmSync(compiledApiDir, { recursive: true, force: true });
    console.log('API build output ready');
}

if (require.main === module) {
    fixFunctionImports();
}

module.exports = { fixFunctionImports };
