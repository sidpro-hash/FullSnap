import { DEFAULT_FILENAME_TEMPLATE } from "./filename";

export type ImageFormat = "png" | "jpeg";

export type PdfPaper =
  | "letter-portrait"
  | "letter-landscape"
  | "legal-portrait"
  | "legal-landscape"
  | "a4-portrait"
  | "a4-landscape"
  | "full";

export interface FullSnapOptions {
  imageFormat: ImageFormat;
  jpegQuality: number;
  /** Store PDF pages as JPEG where that is clearly smaller. */
  smallerPdfs: boolean;
  filenameTemplate: string;
  pdfPaper: PdfPaper;
  smartPdfSplit: boolean;
  pdfUrlDate: boolean;
  downloadDirectory: string;
  saveAs: boolean;
  autoDownload: boolean;
  fitGoogleDocsCopy: boolean;
}

export interface InnerRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageMetrics {
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  windowWidth: number;
  windowHeight: number;
  devicePixelRatio: number;
  scrollX: number;
  scrollY: number;
  innerScroller: boolean;
  innerRect?: InnerRect;
}

export interface CaptureTile {
  x: number;
  y: number;
  dataUrl: string;
  cropTop: number;
  cropLeft: number;
}

export interface CaptureRecord {
  id: string;
  createdAt: number;
  url: string;
  title: string;
  width: number;
  height: number;
  mimeType: string;
  blob: Blob;
  parts?: Blob[];
  /** The page kept growing, so capture stopped at the height limit. */
  truncated?: boolean;
}

export interface CaptureSummary {
  id: string;
  createdAt: number;
  url: string;
  title: string;
  width: number;
  height: number;
  partCount: number;
}

export type EditorTool =
  | "select"
  | "rect"
  | "oval"
  | "line"
  | "arrow"
  | "text"
  | "redact"
  | "pixelate"
  | "blur"
  | "sticker"
  | "crop";

export interface LayerBase {
  id: string;
  type: EditorTool | "highlight";
}

export interface RectLayer extends LayerBase {
  type: "rect";
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
  fill: string;
  strokeWidth: number;
}

export interface OvalLayer extends LayerBase {
  type: "oval";
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
  fill: string;
  strokeWidth: number;
}

export interface LineLayer extends LayerBase {
  type: "line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeWidth: number;
}

export interface ArrowLayer extends LayerBase {
  type: "arrow";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeWidth: number;
}

export interface TextLayer extends LayerBase {
  type: "text";
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
}

export interface BlurLayer extends LayerBase {
  type: "blur";
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
}

export interface RedactLayer extends LayerBase {
  type: "redact";
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PixelateLayer extends LayerBase {
  type: "pixelate";
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StickerLayer extends LayerBase {
  type: "sticker";
  x: number;
  y: number;
  size: number;
  emoji: string;
}

export type EditorLayer =
  | RectLayer
  | OvalLayer
  | LineLayer
  | ArrowLayer
  | TextLayer
  | RedactLayer
  | PixelateLayer
  | BlurLayer
  | StickerLayer;

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EditorDocument {
  crop: CropRect | null;
  padding: number;
  borderWidth: number;
  borderColor: string;
  paddingColor: string;
  showUrl: boolean;
  showDate: boolean;
  dateFormat: "date" | "datetime";
  layers: EditorLayer[];
}

export const DEFAULT_OPTIONS: FullSnapOptions = {
  imageFormat: "png",
  jpegQuality: 0.92,
  smallerPdfs: true,
  filenameTemplate: DEFAULT_FILENAME_TEMPLATE,
  pdfPaper: "a4-portrait",
  smartPdfSplit: true,
  pdfUrlDate: false,
  downloadDirectory: "FullSnap",
  saveAs: false,
  autoDownload: false,
  fitGoogleDocsCopy: true,
};

export const DEFAULT_EDITOR_DOCUMENT: EditorDocument = {
  crop: null,
  padding: 0,
  borderWidth: 0,
  borderColor: "#0f766e",
  paddingColor: "#f8fafc",
  showUrl: false,
  showDate: false,
  dateFormat: "datetime",
  layers: [],
};
