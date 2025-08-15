import fs from 'fs-extra';
import path from 'path';

async function build() {
  try {
    console.log('Building tibeb-ui...');
    
    // Create dist directory if it doesn't exist
    await fs.ensureDir('dist');
    
    // Files and directories to copy
    const copyOperations = [
      { src: 'index.js', dest: 'dist/index.js' },
      { src: 'registry.json', dest: 'dist/registry.json' },
      { src: 'utils', dest: 'dist/utils' },
      { src: 'components', dest: 'dist/components' },
      { src: 'lib', dest: 'dist/lib' },
      { src: 'commands', dest: 'dist/commands' }
    ];
    
    // Execute copy operations in parallel
    await Promise.all(
      copyOperations.map(async ({ src, dest }) => {
        try {
          const srcPath = path.resolve(src);
          const destPath = path.resolve(dest);
          
          // Check if source exists before copying
          const exists = await fs.pathExists(srcPath);
          if (exists) {
            const stats = await fs.stat(srcPath);
            if (stats.isDirectory()) {
              await fs.ensureDir(destPath);
              await fs.copy(srcPath, destPath);
            } else {
              await fs.copyFile(srcPath, destPath);
            }
            console.log(`✓ Copied ${src} to ${dest}`);
          } else {
            console.log(`⚠️  Source does not exist: ${src}`);
          }
        } catch (error) {
          console.error(`Error copying ${src} to ${dest}:`, error.message);
          throw error;
        }
      })
    );
    
    console.log('Build completed successfully!');
  } catch (error) {
    console.error('Build failed:', error);
    process.exit(1);
  }
}

build();
