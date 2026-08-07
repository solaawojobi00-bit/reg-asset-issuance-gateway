export interface ApproveRequestBody {
  tx: string;
}

export type ApproveResponseBody =
  { status: 'success'; tx: string } | { status: 'rejected'; error: string };
