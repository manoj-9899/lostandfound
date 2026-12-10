import multer from 'multer';

export function errorHandler(err, _req, res, _next) {
  if (!err) {
    return res.status(500).json({ error: 'Unexpected server error.' });
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'Image file is too large. Maximum allowed size is 5 MB.',
      });
    }
    return res.status(400).json({
      error: 'Invalid file upload. Please upload a single JPEG, PNG, or WebP image.',
    });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'Invalid JSON request payload.',
    });
  }

  if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({
      error: 'A record with this unique value already exists.',
    });
  }

  const statusCode =
    Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : 500;

  if (statusCode >= 500) {
    console.error('[CampusLedger API Error]', err.message);
  }

  return res.status(statusCode).json({
    error: statusCode >= 500 ? 'Internal server error. Please try again.' : err.message,
  });
}
