declare module 'unzipper' {
  interface Entry {
    path: string;
    type: string;
    buffer(): Promise<Buffer>;
  }

  interface Directory {
    files: Entry[];
  }

  const unzipper: {
    Open: {
      buffer(buffer: Buffer): Promise<Directory>;
    };
  };

  export default unzipper;
}
