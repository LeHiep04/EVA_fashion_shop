import multer from "multer";
import sharp from "sharp";

export const maxImageBytes = 5 * 1024 * 1024;
export const maxTotalImageBytes = 20 * 1024 * 1024;
const maxPixels = 12_000_000;
const maxEdge = 6000;
const formats = new Map([["image/jpeg", "jpeg"], ["image/png", "png"], ["image/webp", "webp"]]);
const totalBytes = Symbol("uploadImageBytes");

function uploadError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function tooLarge() {
  return uploadError("Tổng dung lượng ảnh không được vượt quá 20 MB.", 413);
}

function invalidImage() {
  return uploadError("Nội dung ảnh phải đúng định dạng JPG, PNG hoặc WEBP và không vượt quá giới hạn kích thước.");
}

// Bound the accumulated file bytes while parsing, not after all files are buffered.
const storage = {
  _handleFile(req, file, done) {
    const chunks = [];
    let size = 0;
    let error;
    let finished = false;
    function finish(err, result) {
      if (finished) return;
      finished = true;
      chunks.length = 0;
      done(err, result);
    }
    file.stream.on("data", chunk => {
      req[totalBytes] = (req[totalBytes] ?? 0) + chunk.length;
      size += chunk.length;
      if (req[totalBytes] > maxTotalImageBytes) error = tooLarge();
      if (error) chunks.length = 0;
      else chunks.push(chunk);
    });
    file.stream.once("error", err => finish(err));
    file.stream.once("end", () => {
      if (error) return finish(error);
      finish(null, { buffer: Buffer.concat(chunks, size), size });
    });
  },
  _removeFile(_req, file, done) {
    delete file.buffer;
    done(null);
  },
};

function fileFilter(_req, file, cb) {
  if (formats.has(file.mimetype)) return cb(null, true);
  cb(uploadError("Chỉ hỗ trợ ảnh JPG, PNG hoặc WEBP."));
}

export async function normalizeCatalogImage(file) {
  const { buffer, mimetype } = file;
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw invalidImage();
  if (buffer.length > maxImageBytes) throw uploadError("Ảnh không được vượt quá 5 MB.", 413);
  const format = formats.get(mimetype);
  if (!format) throw invalidImage();
  // Reject APNG explicitly; some decoders expose only its first frame.
  if (format === "png") {
    for (let offset = 8; offset + 12 <= buffer.length;) {
      const length = buffer.readUInt32BE(offset);
      const name = buffer.toString("ascii", offset + 4, offset + 8);
      if (name === "acTL") throw invalidImage();
      offset += length + 12;
      if (name === "IEND") break;
    }
  }
  let output;
  try {
    const image = sharp(buffer, { failOn: "warning", limitInputPixels: maxPixels, ignoreIcc: true });
    const { format: actual, width, height, pages } = await image.metadata();
    if (actual !== format || !width || !height || (pages ?? 1) !== 1 ||
        width > maxEdge || height > maxEdge || width * height > maxPixels) throw invalidImage();
    // Re-encode pixels without keepMetadata/withMetadata; preserve PNG/WebP alpha.
    output = await image.autoOrient().toFormat(format, format === "png" ? { compressionLevel: 6 } : { quality: 90 }).toBuffer();
  } catch {
    throw invalidImage();
  }
  if (!output.length || output.length > maxImageBytes) throw uploadError("Ảnh sau xử lý vượt quá 5 MB.", 413);
  return { ...file, buffer: output, size: output.length };
}

function wrap(parse) {
  return (req, res, next) => {
    parse(req, res, error => {
      if (error) {
        if (error instanceof multer.MulterError) error.status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        return next(error);
      }
      void (async () => {
        const files = req.file ? [req.file] : Array.isArray(req.files) ? req.files : Object.values(req.files ?? {}).flat();
        let total = 0;
        for (const file of files) {
          const normalized = await normalizeCatalogImage(file);
          total += normalized.size;
          if (total > maxTotalImageBytes) throw tooLarge();
          Object.assign(file, normalized);
        }
      })().then(() => next(), next);
    });
  };
}

export function createImageUpload(limits = { fileSize: maxImageBytes, files: 10 }) {
  const files = Math.min(limits.files ?? 10, 10);
  const fields = Math.min(limits.fields ?? 32, 32);
  const parser = multer({ storage, fileFilter, limits: {
    ...limits,
    fileSize: Math.min(limits.fileSize ?? maxImageBytes + 1, maxImageBytes + 1),
    files, fields,
    fieldSize: Math.min(limits.fieldSize ?? 262144, 262144),
    fieldNameSize: 128,
    parts: files + fields + 1,
  } });
  return {
    single: name => wrap(parser.single(name)),
    array: (name, count) => wrap(parser.array(name, count)),
    fields: definitions => wrap(parser.fields(definitions)),
    none: () => wrap(parser.none()),
  };
}

export default createImageUpload({ fileSize: maxImageBytes + 1, files: 10 });
