// 上传构建产物到 COS（供自动更新使用）
// 用法: NODE_PATH=根目录/node_modules node scripts/upload-to-cos.js
const path = require('path');
const fs = require('fs');

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '_cos-config.json'), 'utf-8'));
const COS = require('cos-nodejs-sdk-v5');
const cos = new COS({ SecretId: cfg.SecretId, SecretKey: cfg.SecretKey });

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf-8'));
const version = pkg.version;
const releaseDir = path.join(__dirname, '..', 'release');

const files = [
  `蜜蜂数据 Setup ${version}.exe`,
  `蜜蜂数据 Setup ${version}.exe.blockmap`,
  'latest.yml',
];

const missing = files.filter((f) => !fs.existsSync(path.join(releaseDir, f)));
if (missing.length > 0) {
  console.error('Missing files:', missing.join(', '));
  process.exit(1);
}

async function uploadFile(filename) {
  return new Promise((resolve, reject) => {
    const filePath = path.join(releaseDir, filename);
    const sizeMB = (fs.statSync(filePath).size / 1024 / 1024).toFixed(1);
    console.log(`Uploading ${filename} (${sizeMB} MB)...`);
    cos.putObject({
      Bucket: cfg.Bucket,
      Region: cfg.Region,
      Key: filename,
      Body: fs.createReadStream(filePath),
      ACL: 'public-read',
      onProgress: (info) => {
        const pct = Math.round(info.percent * 100);
        process.stdout.write(`\r  ${pct}%  ${(info.speed / 1024 / 1024).toFixed(1)} MB/s`);
      },
    }, (err, data) => {
      if (err) { reject(err); return; }
      process.stdout.write('\n  Done.\n');
      resolve(data);
    });
  });
}

(async () => {
  try {
    for (const f of files) {
      await uploadFile(f);
    }
    console.log('\nAll files uploaded!');
    console.log(`Update URL: https://${cfg.Bucket}.cos.${cfg.Region}.myqcloud.com/latest.yml`);
  } catch (err) {
    console.error('Upload failed:', err);
    process.exit(1);
  }
})();
