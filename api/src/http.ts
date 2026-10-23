/** An error the client should see: the status and a message the web app can show. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The request was wrong (400). */
export const badRequest = (message: string) => new HttpError(400, message);
/** There is no such thing (404). */
export const notFound = (message: string) => new HttpError(404, message);
