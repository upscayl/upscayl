import { imageFormats } from "../../common/image-formats";

export type ImageFormat = (typeof imageFormats)[number];

export type SdServer = {
  process: import("child_process").ChildProcessWithoutNullStreams;
  request: (route: string, body?: object) => Promise<any>;
  warm?: boolean;
};
