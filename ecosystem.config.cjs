const path = require('path');

module.exports = {
  apps: [
    {
      name: 'pyq-api',
      cwd: path.join(__dirname, 'apps', 'api'),
      script: 'dist/server.js',
      instances: 1,
      autorestart: true,
      watch: false,
      windowsHide: true,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
      },
      out_file: path.join(__dirname, 'logs', 'api-out.log'),
      error_file: path.join(__dirname, 'logs', 'api-err.log'),
      merge_logs: true,
    },
    {
      name: 'pyq-web',
      cwd: path.join(__dirname, 'apps', 'web'),
      script: path.join(__dirname, 'node_modules', 'next', 'dist', 'bin', 'next'),
      args: 'start -p 3000',
      instances: 1,
      autorestart: true,
      watch: false,
      windowsHide: true,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
      },
      out_file: path.join(__dirname, 'logs', 'web-out.log'),
      error_file: path.join(__dirname, 'logs', 'web-err.log'),
      merge_logs: true,
    },
    {
      name: 'pyq-worker',
      cwd: path.join(__dirname, 'services', 'pdf-worker'),
      script: path.join(__dirname, 'services', 'pdf-worker', '.venv', 'Scripts', 'pythonw.exe'),
      args: 'main.py',
      interpreter: 'none',
      instances: 1,
      autorestart: true,
      watch: false,
      windowsHide: true,
      max_memory_restart: '1024M',
      out_file: path.join(__dirname, 'logs', 'worker-out.log'),
      error_file: path.join(__dirname, 'logs', 'worker-err.log'),
      merge_logs: true,
    },
  ],
};
