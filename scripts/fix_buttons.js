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

walkSync('src', (filePath) => {
  if (filePath.endsWith('.tsx') || filePath.endsWith('.jsx')) {
    let content = fs.readFileSync(filePath, 'utf8');
    let originalContent = content;
    
    // This regex looks for `<button` that doesn't have `type=` inside its opening tag.
    // It's a bit tricky because of multiline opening tags and props, but a simple regex might cover 99% of cases.
    // Regex: <button(?![^>]*type=)
    
    // A more robust approach:
    content = content.replace(/<button(\s+(?:[^>]*?))?>/g, (match, p1) => {
      if (!p1) {
        return '<button type="button">';
      }
      if (p1.includes('type=')) {
        return match;
      }
      return `<button type="button"${p1}>`;
    });

    if (content !== originalContent) {
      fs.writeFileSync(filePath, content, 'utf8');
      console.log(`Updated ${filePath}`);
      modifiedFiles++;
    }
  }
});

console.log(`Finished. Modified ${modifiedFiles} files.`);
