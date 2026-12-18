// ApiError carries an HTTP status + machine-readable code; the error handler formats it.
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const sendSuccess = (res, data, { status = 200, meta } = {}) =>
  res.status(status).json(meta ? { success: true, data, meta } : { success: true, data });

module.exports = { ApiError, sendSuccess };
