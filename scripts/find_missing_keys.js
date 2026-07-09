import fs from 'fs';
import path from 'path';

function walkSync(currentDirPath, callback) {
  fs.readdirSync(currentDirPath).forEach(function (name) {
    var filePath = path.join(currentDirPath, name);
    var stat = fs.statSync(filePath);
    if (stat.isFile()) {
      callback(filePath, stat);
    } else if (stat.isDirectory()) {
      walkSync(filePath, callback);
    }
  });
}

let modifiedFiles = 0;
let errorsFound = [];

walkSync('src', (filePath) => {
  if (filePath.endsWith('.tsx') || filePath.endsWith('.jsx')) {
    let content = fs.readFileSync(filePath, 'utf8');
    
    // Look for .map( followed by an arrow function returning JSX without a key
    // This is hard to do perfectly with regex, but we can look for .map((var, index) => <element )
    const lines = content.split('\n');
    let modified = false;
    
    for (let i = 0; i < lines.length; i++) {
        // Very basic heuristic for missing keys
        if (lines[i].includes('.map(')) {
            // Check if the next non-empty line starts a JSX tag
            let j = i;
            while(j < lines.length && j < i + 5) {
                let line = lines[j];
                // if it has something like <div className=... without key
                if (line.match(/<\w+\s+/) && !line.includes('key={') && !line.includes('key=')) {
                    // It's a potential missing key. We won't auto-fix this one to avoid breaking things,
                    // but we will log it.
                    // Actually, let's just log it to manually inspect
                    errorsFound.push(`${filePath}:${j+1}: ${line.trim()}`);
                }
                if (line.includes('=>') || line.match(/<\w+/)) {
                    break;
                }
                j++;
            }
        }
    }
  }
});

fs.writeFileSync('scripts/missing_keys.log', errorsFound.join('\n'));
console.log(`Found ${errorsFound.length} potential missing keys. Saved to scripts/missing_keys.log`);
