import dotenv from 'dotenv';
import path from 'path';

// Load root .env when running inside monorepo
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const rawStorageRoot = process.env.STORAGE_ROOT || '../../storage';
const resolvedStorageRoot = path.isAbsolute(rawStorageRoot)
  ? rawStorageRoot
  : path.resolve(__dirname, '../../../../', rawStorageRoot.replace(/^\.\//, ''));

const nodeEnv = process.env.NODE_ENV || 'development';
if (nodeEnv === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is required in production');
}

export const env = {
  nodeEnv,
  port: Number(process.env.API_PORT || 4000),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  jwtSecret: process.env.JWT_SECRET || 'pyq-studio-dev-fallback-secret-change-in-prod',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  storageDriver: (process.env.STORAGE_DRIVER || 'local') as 'local' | 's3',
  storageRoot: resolvedStorageRoot,
  maxUploadSizeMb: Number(process.env.MAX_UPLOAD_SIZE_MB || 50),
};
