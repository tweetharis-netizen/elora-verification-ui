const fs = require('fs');
const path = require('path');

function walk(dir, callback) {
    fs.readdirSync(dir).forEach(f => {
        let dirPath = path.join(dir, f);
        let isDirectory = fs.statSync(dirPath).isDirectory();
        if (isDirectory) {
            walk(dirPath, callback);
        } else {
            callback(path.join(dir, f));
        }
    });
}

walk(path.join(__dirname, 'src'), function(filepath) {
    if (filepath.endsWith('.tsx') || filepath.endsWith('.ts')) {
        const content = fs.readFileSync(filepath, 'utf-8');
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].toLowerCase();
            if (line.includes('student') && line.includes('parent')) {
                console.log(filepath + ':' + (i+1) + ': ' + lines[i].trim());
            }
        }
    }
});
