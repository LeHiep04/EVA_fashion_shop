import multer from "multer";
import sharp from "sharp";
import { TryOnError } from "../utils/tryon-error.js";

const fileLimit = 5 * 1024 * 1024;
const bodyLimit = fileLimit + 16 * 1024;
const pixelLimit = 12_000_000;
const maxEdge = 4096;
const pngHeader = Buffer.from("89504e470d0a1a0a", "hex");

export function wipeTryOnUpload(file) {
  file?.buffer?.fill(0);
  if (file) delete file.buffer;
}

const upload = multer({
  storage: {
    _handleFile(req, file, done) {
      const chunks = [];
      const wipeChunks = () => {
        for (const chunk of chunks) chunk.fill(0);
        chunks.length = 0;
      };
      let aborted = false;
      const abort = () => { aborted = true; wipeChunks(); };
      req.once("aborted", abort);
      file.stream.on("data", chunk => { if (aborted) chunk.fill(0); else chunks.push(chunk); });
      file.stream.once("end", () => {
        req.off("aborted", abort);
        const buffer = aborted ? undefined : Buffer.concat(chunks);
        wipeChunks();
        done(aborted ? new TryOnError("TRYON_REQUEST_INVALID") : null, { buffer });
      });
      file.stream.once("close", () => {
        req.off("aborted", abort);
        wipeChunks();
      });
      file.stream.once("error", abort);
    },
    _removeFile(_req, file, done) { wipeTryOnUpload(file); done(null); },
  },
  limits: { fileSize: fileLimit + 1, files: 1, fields: 5, parts: 7, fieldSize: 128, fieldNameSize: 32 },
}).single("userImage");

export function readTryOnUpload(req, res) {
  if (!req.is("multipart/form-data") || (req.get("content-encoding") ?? "identity").toLowerCase() !== "identity") {
    throw new TryOnError("TRYON_REQUEST_INVALID");
  }
  const length = req.get("content-length");
  if (!/^\d{1,10}$/.test(length ?? "")) throw new TryOnError("TRYON_REQUEST_INVALID");
  if (Number(length) > bodyLimit) throw new TryOnError("TRYON_IMAGE_TOO_LARGE");
  return new Promise((resolve, reject) => {
    upload(req, res, error => {
      if (error || !req.file?.buffer) {
        wipeTryOnUpload(req.file);
        return reject(new TryOnError(error?.code === "LIMIT_FILE_SIZE" ? "TRYON_IMAGE_TOO_LARGE" : "TRYON_REQUEST_INVALID"));
      }
      return resolve(req.file);
    });
  });
}

function imageFormat(buffer) {
  if (buffer.subarray(0, 3).toString("hex") === "ffd8ff") return "jpeg";
  if (buffer.subarray(0, 8).equals(pngHeader)) return "png";
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "webp";
  return undefined;
}

function validatePngChunks(buffer) {
  for (let offset = 8; offset + 12 <= buffer.length;) {
    const size = buffer.readUInt32BE(offset);
    const kind = buffer.toString("ascii", offset + 4, offset + 8);
    offset += size + 12;
    if (offset > buffer.length || kind === "acTL") break;
    if (kind === "IEND" && size === 0 && offset === buffer.length) return;
  }
  throw new TryOnError("TRYON_IMAGE_INVALID");
}

export async function normalizeTryOnImage(file) {
  const { buffer } = file;
  if (buffer.length > fileLimit) throw new TryOnError("TRYON_IMAGE_TOO_LARGE");
  const format = imageFormat(buffer);
  if (!format || file.mimetype !== `image/${format}`) throw new TryOnError("TRYON_IMAGE_FORMAT");
  if (format === "png") validatePngChunks(buffer);
  try {
    const image = sharp(buffer, { failOn: "warning", limitInputPixels: pixelLimit, ignoreIcc: true });
    const { width, height, pages } = await image.metadata();
    if (!width || !height || pages > 1) throw new TryOnError("TRYON_IMAGE_INVALID");
    if (width > maxEdge || height > maxEdge || width * height > pixelLimit) {
      throw new TryOnError("TRYON_IMAGE_TOO_LARGE");
    }
    return await image.autoOrient().jpeg().toBuffer();
  } catch (error) {
    if (error instanceof TryOnError) throw error;
    throw new TryOnError("TRYON_IMAGE_INVALID");
  }
}

export async function validateTryOnImage(file) {
  const normalized = await normalizeTryOnImage(file);
  normalized.fill(0);
}
