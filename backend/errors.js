export class ApiError extends Error {
  constructor(status, code, message, retryable = false) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export const invalid = (message) => new ApiError(400, 'INVALID_INPUT', message);
export const tooLarge = () => new ApiError(413, 'UPLOAD_TOO_LARGE',
  'Use at most five files, 10 MB per file and 14 MB combined.');
