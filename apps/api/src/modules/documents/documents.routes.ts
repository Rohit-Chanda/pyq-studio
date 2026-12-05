import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import {
  deleteDocument,
  getDocument,
  listDocuments,
  pdfUploadMiddleware,
  streamDocumentDiagram,
  streamDocumentPageImage,
  streamDocumentPdf,
  uploadDocuments,
} from './documents.controller';

export const documentsRouter = Router();

documentsRouter.use(requireAuth);

documentsRouter.post(
  '/upload',
  pdfUploadMiddleware.fields([
    { name: 'files', maxCount: 10 },
    { name: 'file', maxCount: 1 },
  ]),
  uploadDocuments,
);
documentsRouter.get('/', listDocuments);
documentsRouter.get('/:id', getDocument);
documentsRouter.get('/:id/file', streamDocumentPdf);
documentsRouter.get('/:id/pages/:pageNumber/image', streamDocumentPageImage);
documentsRouter.get('/:id/diagrams/:filename', streamDocumentDiagram);
documentsRouter.delete('/:id', deleteDocument);
