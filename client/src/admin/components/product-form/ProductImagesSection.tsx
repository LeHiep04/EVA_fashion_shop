/**
 * [File]: ProductImagesSection.tsx
 * [Khu vực]: Admin Product Form
 * [Mô tả]: Phần quản lý upload file ảnh, nhập URL ảnh và chọn ảnh đại diện chính (la_anh_chinh)
 * [Hàm / Thành phần chính]: ProductImagesSection, apiOrigin, hasAnyImage, imageUrl
 */
import { ImagePlus, Plus, X } from "lucide-react";
import type { AdminProductImage } from "../../../services/productService";
import type { MainImageTarget } from "./types";

interface ProductImagesSectionProps {
  existingImages: AdminProductImage[];
  imageUrls: string[];
  images: File[];
  imageUrlInput: string;
  onChangeImageUrlInput: (value: string) => void;
  onImageFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onAddImageUrl: () => void;
  onRemoveExistingImage: (id: number) => void;
  onRemoveImageUrl: (index: number) => void;
  onRemoveImageFile: (index: number) => void;
  isMainImage: (target: MainImageTarget) => boolean;
  onSelectMainImage: (target: MainImageTarget) => void;
}

export default function ProductImagesSection({
  existingImages,
  imageUrls,
  images,
  imageUrlInput,
  onChangeImageUrlInput,
  onImageFileChange,
  onAddImageUrl,
  onRemoveExistingImage,
  onRemoveImageUrl,
  onRemoveImageFile,
  isMainImage,
  onSelectMainImage,
}: ProductImagesSectionProps) {
  const apiOrigin = (
    import.meta.env.VITE_API_URL || "http://localhost:3000/api"
  ).replace(/\/api\/?$/, "");

  const hasAnyImage =
    existingImages.length > 0 || images.length > 0 || imageUrls.length > 0;

  return (
    <section className="product-form-section">
      <h3>Hình ảnh sản phẩm</h3>
      <p className="product-form-hint">
        Bạn có thể tải ảnh từ máy tính hoặc dán URL ảnh online. Ảnh đại diện sẽ
        được dùng làm ảnh chính của sản phẩm.
      </p>

      <label className="product-image-upload">
        <ImagePlus size={25} />
        <span>Chọn hình ảnh từ máy tính</span>
        <small>JPG, PNG, WEBP – tối đa 5MB/ảnh</small>

        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={onImageFileChange}
          hidden
        />
      </label>

      <div className="product-image-url">
        <label className="product-form-field">
          <span>Hoặc nhập URL ảnh online</span>

          <input
            type="url"
            value={imageUrlInput}
            onChange={(event) => onChangeImageUrlInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onAddImageUrl();
              }
            }}
            placeholder="https://example.com/product-image.jpg"
          />
        </label>

        <button
          type="button"
          className="product-add-variant"
          onClick={onAddImageUrl}
        >
          <Plus size={16} />
          Thêm URL
        </button>
      </div>

      {hasAnyImage && (
        <div className="product-image-list">
          {existingImages.map((image) => {
            const imageUrl = image.url_anh.startsWith("http")
              ? image.url_anh
              : image.url_anh.startsWith("/assets/")
                ? image.url_anh
                : `${apiOrigin}${image.url_anh}`;

            const target: MainImageTarget = { type: "existing", id: image.ma_anh };

            return (
              <div className="product-image-item" key={`old-${image.ma_anh}`}>
                <img
                  src={imageUrl}
                  alt="Ảnh sản phẩm"
                  onError={(event) => {
                    event.currentTarget.style.opacity = "0.3";
                  }}
                />

                {isMainImage(target) && <span>Ảnh đại diện</span>}

                <button
                  type="button"
                  className="product-image-main-button"
                  onClick={() => onSelectMainImage(target)}
                >
                  {isMainImage(target) ? "Đang chọn" : "Chọn làm đại diện"}
                </button>

                <button
                  type="button"
                  onClick={() => onRemoveExistingImage(image.ma_anh)}
                  aria-label="Xóa ảnh"
                >
                  <X size={15} />
                </button>
              </div>
            );
          })}

          {imageUrls.map((url, index) => {
            const target: MainImageTarget = { type: "url", url };
            return (
              <div className="product-image-item" key={`url-${index}`}>
                <img
                  src={url}
                  alt="Ảnh sản phẩm mới"
                  onError={(event) => {
                    event.currentTarget.style.opacity = "0.3";
                  }}
                />

                {isMainImage(target) && <span>Ảnh đại diện</span>}

                <button
                  type="button"
                  className="product-image-main-button"
                  onClick={() => onSelectMainImage(target)}
                >
                  {isMainImage(target) ? "Đang chọn" : "Chọn làm đại diện"}
                </button>

                <button
                  type="button"
                  onClick={() => onRemoveImageUrl(index)}
                  aria-label="Xóa ảnh"
                >
                  <X size={15} />
                </button>
              </div>
            );
          })}

          {images.map((image, index) => {
            const target: MainImageTarget = { type: "file", file: image };
            return (
              <div
                className="product-image-item"
                key={`${image.name}-${index}`}
              >
                <img src={URL.createObjectURL(image)} alt={image.name} />

                {isMainImage(target) && <span>Ảnh đại diện</span>}

                <button
                  type="button"
                  className="product-image-main-button"
                  onClick={() => onSelectMainImage(target)}
                >
                  {isMainImage(target) ? "Đang chọn" : "Chọn làm đại diện"}
                </button>

                <button
                  type="button"
                  onClick={() => onRemoveImageFile(index)}
                  aria-label="Xóa ảnh"
                >
                  <X size={15} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
