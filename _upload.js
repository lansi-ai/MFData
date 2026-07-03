const COS = require('cos-nodejs-sdk-v5');
const fs = require('fs');
const path = require('path');

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '_cos-config.json'), 'utf-8'));
const cos = new COS({ SecretId: cfg.SecretId, SecretKey: cfg.SecretKey });

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf-8'));
const version = pkg.version;
const distDir = path.join(__dirname, 'dist');

// 需要上传的文件
const files = [
  `蜜蜂数据 Setup ${version}.exe`,
  `蜜蜂数据 Setup ${version}.exe.blockmap`,
  'latest.yml',
];

// 检查文件是否存在
const missing = files.filter(f => !fs.existsSync(path.join(distDir, f)));
if (missing.length > 0) {
  console.error('Missing files:', missing.join(', '));
  console.log('Run npm run build first.');
  process.exit(1);
}

async function uploadFile(filename) {
  return new Promise((resolve, reject) => {
    const filePath = path.join(distDir, filename);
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
      console.log('  Done.');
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
