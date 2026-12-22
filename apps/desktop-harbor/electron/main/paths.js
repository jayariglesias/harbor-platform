const fs = require('fs');
const path = require('path');

function scriptsDir() {
  const candidates = [
    path.join(__dirname, '../../../../scripts'),
    path.join(process.resourcesPath || '', 'scripts'),
  ];
  return (
    candidates.find((dir) => fs.existsSync(path.join(dir, 'inspect.sh'))) ||
    candidates[0]
  );
}

module.exports = {
  scriptsDir,
};
