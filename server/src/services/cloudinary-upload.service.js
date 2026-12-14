/**
 * [File]: cloudinary-upload.service.js
 * [Khu vực]: Backend Service Upload
 * [Mô tả]: Upload avatar/ảnh sản phẩm lên Cloudinary và dọn ảnh rác khi Transaction rollback
 * [Hàm / Thành phần chính]: uploadImageToCloudinary, stream, uploadAvatarToCloudinary, uploadProductImages, images, result, cleanupUploadedImages
 */

import cloudinary from "../config/cloudinary.js";

export function uploadImageToCloudinary(file, folder = "eva-fashion/products") {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }

        if (!result?.secure_url || !result.public_id) {
          return reject(
            new Error("Cloudinary không trả về thông tin ảnh.")
          );
        }

        resolve({
          url: result.secure_url,
          publicId: result.public_id,
        });
      }
    );

    stream.on("error", reject);
    stream.end(file.buffer);
  });
}

export function uploadAvatarToCloudinary(file) {
  return uploadImageToCloudinary(file, "eva-fashion/avatars");
}

export async function uploadProductImages(
  files,
  uploadedAssetIds = []
) {
  const images = [];

  for (const [index, file] of files.entries()) {
    const result = await uploadImageToCloudinary(file);

    uploadedAssetIds.push(result.publicId);

    images.push({
      url: result.url,
      type: "file",
      fileIndex: index,
    });
  }

  return images;
}

export async function cleanupUploadedImages(publicIds) {
  await Promise.allSettled(
    publicIds.map((publicId) =>
      cloudinary.uploader.destroy(publicId)
    )
  );
}
