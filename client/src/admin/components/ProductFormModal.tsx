import { useEffect, useState } from "react";
import axios from "axios";
import {
  X,
  Plus,
  Trash2,
  Upload,
  ImagePlus,
  LoaderCircle,
} from "lucide-react";

import {
  createProduct,
  updateProduct,
  getProductOptions,
  getAdminProductById,
  quickCreateOption,
} from "../../services/productService";

import type {
  ProductOptions,
  AdminProductImage,
  AdminProductSizeGuide,
  AdminProductVariant,
  QuickOptionType,
} from "../../services/productService";

import VariantMatrixSection from "./product-form/VariantMatrixSection";
import type { ProductVariant } from "./product-form/types";
import "../styles/product-form.css";

interface ProductFormModalProps {
  onClose: () => void;
  onSuccess: () => void;
  productId?: number;
}

const initialVariant: ProductVariant = {
  ma_mau: "",
  ma_size: "",
  sku: "",
  so_luong_ton: 0,
  gia_rieng: "",
};

function formVariant(variant: AdminProductVariant): ProductVariant {
  return {
    ma_bien_the: variant.ma_bien_the, ma_mau: String(variant.ma_mau), ma_size: String(variant.ma_size), sku: variant.sku,
    so_luong_ton: variant.so_luong_ton, original_stock: variant.so_luong_ton, stock_version: variant.stock_version,
    gia_rieng: variant.gia_rieng == null ? "" : String(variant.gia_rieng),
  };
}

function createSlug(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function ProductFormModal({
  onClose,
  onSuccess,
  productId,
}: ProductFormModalProps) {
  const [options, setOptions] = useState<ProductOptions | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [creatingOption, setCreatingOption] = useState(false);
  const [error, setError] = useState("");
  const [stockChanged, setStockChanged] = useState(false);
  const [removedStockVersions, setRemovedStockVersions] = useState<Record<string, string>>({});

  const [tenSp, setTenSp] = useState("");
  const [maDm, setMaDm] = useState("");
  const [maThuongHieu, setMaThuongHieu] = useState("");
  const [maChatLieu, setMaChatLieu] = useState("");
  const [maPhongCach, setMaPhongCach] = useState("");
  const [moTa, setMoTa] = useState("");
  const [huongDanBaoQuan, setHuongDanBaoQuan] = useState("");
  const [gia, setGia] = useState("");
  const [giaKhuyenMai, setGiaKhuyenMai] = useState("");
  const [trangThai, setTrangThai] = useState("NEW");

  const [images, setImages] = useState<File[]>([]);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [existingImages, setExistingImages] = useState<AdminProductImage[]>([]);
  const [mainImage, setMainImage] = useState<{
    type: "existing" | "url" | "file";
    id?: number;
    url?: string;
    file?: File;
  } | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>([
    { ...initialVariant },
  ]);
  const [sizeGuides, setSizeGuides] = useState<AdminProductSizeGuide[]>([]);
  const [selectedColorsForGen, setSelectedColorsForGen] = useState<number[]>([]);
  const [selectedSizesForGen, setSelectedSizesForGen] = useState<number[]>([]);
  const [genDefaultStock, setGenDefaultStock] = useState<number>(0);
  // Lấy dữ liệu danh mục từ API
  useEffect(() => {
    let isMounted = true;

    const loadFormData = async () => {
        try {
        const optionData = await getProductOptions();

        if (!isMounted) return;

        setOptions(optionData);

        if (productId) {
            const product = await getAdminProductById(productId);

            if (!isMounted) return;

            setTenSp(product.ten_sp);
            setMaDm(String(product.ma_dm));
            setMaThuongHieu(
            product.ma_thuong_hieu ? String(product.ma_thuong_hieu) : ""
            );
            setMaChatLieu(
            product.ma_chat_lieu ? String(product.ma_chat_lieu) : ""
            );
            setMaPhongCach(
            product.ma_phong_cach ? String(product.ma_phong_cach) : ""
            );
            setMoTa(product.mo_ta || "");
            setHuongDanBaoQuan(product.huong_dan_bao_quan || "");
            setGia(String(product.gia));
            setGiaKhuyenMai(
            product.gia_khuyen_mai !== null
                ? String(product.gia_khuyen_mai)
                : ""
            );
            setTrangThai(product.trang_thai);

            setExistingImages(product.images);
            setSizeGuides(
              (product.sizeGuides || []).map((item) => ({
                ...item,
                ma_size: Number(item.ma_size),
                ten_size: item.ten_size,
              }))
            );
            const currentMainImage = product.images.find(
              (image) => Number(image.la_anh_chinh) === 1
            );

            setMainImage(
              currentMainImage
                ? {
                    type: "existing",
                    id: currentMainImage.ma_anh,
                  }
                : null
            );

            setVariants(product.variants.map(formVariant));
        }
        } catch (err) {
        console.error("Load product form error:", err);

        if (isMounted) {
            setError(
            err instanceof Error
                ? err.message
                : "Không thể tải dữ liệu sản phẩm."
            );
        }
        } finally {
        if (isMounted) {
            setLoadingOptions(false);
        }
        }
    };

    void loadFormData();

    return () => {
        isMounted = false;
    };
    }, [productId]);

  const handleImageChange = (
  event: React.ChangeEvent<HTMLInputElement>
) => {
  const selectedFiles = Array.from(event.target.files || []);

  if (
    existingImages.length +
    images.length +
    imageUrls.length +
    selectedFiles.length > 10
  ) {
    setError("Mỗi sản phẩm chỉ được có tối đa 10 hình ảnh.");
    event.target.value = "";
    return;
  }

  const validFiles = selectedFiles.filter((file) =>
    ["image/jpeg", "image/png", "image/webp"].includes(file.type)
  );

  if (validFiles.length !== selectedFiles.length) {
    setError("Chỉ hỗ trợ hình ảnh JPG, PNG hoặc WEBP.");
    event.target.value = "";
    return;
  }

  const oversizedFile = validFiles.find(
    (file) => file.size > 5 * 1024 * 1024
  );

  if (oversizedFile) {
    setError("Mỗi hình ảnh không được vượt quá 5MB.");
    event.target.value = "";
    return;
  }

  setImages((current) => {
    if (!mainImage && validFiles.length > 0) {
      setMainImage({
        type: "file",
        file: validFiles[0],
      });
    }

    return [...current, ...validFiles];
  });
  setError("");
  event.target.value = "";
};

  const removeImage = (index: number) => {
    setImages((current) =>
      current.filter((_, imageIndex) => imageIndex !== index)
    );
  };
  const removeExistingImage = (imageId: number) => {
     setExistingImages((current) =>
        current.filter((image) => image.ma_anh !== imageId)
    );
  };
  const addImageUrl = () => {
    const url = imageUrlInput.trim();

    if (!url) {
        setError("Vui lòng nhập đường dẫn ảnh.");
        return;
    }

    try {
        const parsedUrl = new URL(url);

        if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        throw new Error("URL không hợp lệ");
        }
    } catch {
        setError("Đường dẫn ảnh không hợp lệ. Hãy nhập URL bắt đầu bằng http:// hoặc https://");
        return;
    }

    const totalImages =
        existingImages.length + images.length + imageUrls.length;

    if (totalImages >= 10) {
        setError("Mỗi sản phẩm chỉ được có tối đa 10 hình ảnh.");
        return;
    }

    const duplicated =
        existingImages.some((image) => image.url_anh === url) ||
        imageUrls.includes(url);

    if (duplicated) {
        setError("Đường dẫn ảnh này đã tồn tại.");
        return;
    }

    setImageUrls((current) => {
      if (!mainImage) {
        setMainImage({
          type: "url",
          url,
        });
      }

      return [...current, url];
    });
    setImageUrlInput("");
    setError("");
    };

    const removeImageUrl = (index: number) => {
    setImageUrls((current) =>
        current.filter((_, imageIndex) => imageIndex !== index)
    );
    };

    const selectMainImage = (
      image: {
        type: "existing" | "url" | "file";
        id?: number;
        url?: string;
        file?: File;
      }
    ) => {
      setMainImage(image);
      setError("");
    };

    const isMainImage = (
      image: {
        type: "existing" | "url" | "file";
        id?: number;
        url?: string;
        file?: File;
      }
    ) => {
      if (!mainImage || mainImage.type !== image.type) {
        return false;
      }

      if (image.type === "existing") {
        return mainImage.id === image.id;
      }

      if (image.type === "url") {
        return mainImage.url === image.url;
      }

      return mainImage.file === image.file;
    };

  const addVariant = () => {
    setVariants((current) => [
      ...current,
      { ...initialVariant },
    ]);
  };
  
  const handleQuickAdd = async (type: QuickOptionType) => {
    if (creatingOption || submitting) return;

    const typeNames = {
      category: "danh mục",
      brand: "thương hiệu",
      material: "chất liệu",
      style: "phong cách",
    };

    const name = window.prompt(
      `Nhập tên ${typeNames[type]} mới:`
    );

    if (!name?.trim()) return;

    try {
      setCreatingOption(true);
      setError("");

      const result = await quickCreateOption(type, name.trim());

      const updatedOptions = await getProductOptions();

      setOptions(updatedOptions);

      if (type === "category" && result.ma_dm) {
        setMaDm(String(result.ma_dm));
      }

      if (type === "brand" && result.ma_thuong_hieu) {
        setMaThuongHieu(String(result.ma_thuong_hieu));
      }

      if (type === "material" && result.ma_chat_lieu) {
        setMaChatLieu(String(result.ma_chat_lieu));
      }

      if (type === "style" && result.ma_phong_cach) {
        setMaPhongCach(String(result.ma_phong_cach));
      }
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message ||
          "Không thể tạo mới thuộc tính."
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tạo mới thuộc tính."
        );
      }
    } finally {
      setCreatingOption(false);
    }
  };

  const handleGenerateVariants = () => {
    if (!options) return;

    if (
      selectedColorsForGen.length === 0 ||
      selectedSizesForGen.length === 0
    ) {
      setError("Vui lòng chọn ít nhất một màu sắc và một kích thước.");
      return;
    }

    if (
      !Number.isSafeInteger(genDefaultStock) ||
      genDefaultStock < 0 ||
      genDefaultStock > 2147483647
    ) {
      setError("Tồn kho mặc định không hợp lệ.");
      return;
    }

    const newVariants: ProductVariant[] = [];

    const baseSku = (createSlug(tenSp) || "EVA")
      .toUpperCase()
      .slice(0, 8);

    const usedSkus = new Set(
      variants.map((variant) => variant.sku.trim().toUpperCase())
    );

    for (const colorId of selectedColorsForGen) {
      const colorObj = options.colors.find(
        (color) => Number(color.ma_mau) === colorId
      );

      if (!colorObj) continue;

      const colorName =
        createSlug(colorObj.ten_mau).toUpperCase().slice(0, 3) || "CLR";

      for (const sizeId of selectedSizesForGen) {
        const sizeObj = options.sizes.find(
          (size) => Number(size.ma_size) === sizeId
        );

        if (!sizeObj) continue;

        const exists = variants.some(
          (variant) =>
            Number(variant.ma_mau) === colorId &&
            Number(variant.ma_size) === sizeId
        );

        if (exists) continue;

        const sizeName =
          createSlug(sizeObj.ten_size).toUpperCase().slice(0, 6) || "SZ";

        let sku: string;

        do {
          const suffix = crypto.randomUUID()
            .replace(/-/g, "")
            .slice(0, 12)
            .toUpperCase();

          sku = `${baseSku}-${colorName}-${sizeName}-${suffix}`;
        } while (usedSkus.has(sku));

        usedSkus.add(sku);

        newVariants.push({
          ma_mau: String(colorId),
          ma_size: String(sizeId),
          sku,
          so_luong_ton: genDefaultStock,
          gia_rieng: "",
        });
      }
    }

    if (newVariants.length === 0) {
      setError("Các biến thể được chọn đã tồn tại hoặc không hợp lệ.");
      return;
    }

    const isEmptyVariant =
      variants.length === 1 &&
      !variants[0].ma_bien_the &&
      !variants[0].ma_mau &&
      !variants[0].ma_size &&
      !variants[0].sku &&
      variants[0].so_luong_ton === 0 &&
      !variants[0].gia_rieng;

    if (isEmptyVariant) {
      setVariants(newVariants);
    } else {
      setVariants([...variants, ...newVariants]);
    }

    setError("");
  };
  const updateVariant = (
    index: number,
    field: keyof ProductVariant,
    value: string | number
  ) => {
    setVariants((current) =>
      current.map((variant, variantIndex) =>
        variantIndex === index
          ? { ...variant, [field]: value }
          : variant
      )
    );
  };

  const removeVariant = (index: number) => {
    const { ma_bien_the, stock_version } = variants[index];
    if (ma_bien_the != null && stock_version != null) {
      setRemovedStockVersions(current => ({ ...current, [String(ma_bien_the)]: stock_version }));
    }
    setVariants((current) =>
      current.filter((_, variantIndex) => variantIndex !== index)
    );
  };
  const addSizeGuide = () => {
    setSizeGuides((current) => [
      ...current,
      {
        ma_size: 0,
        ten_size: "",
        chieu_cao_min: null,
        chieu_cao_max: null,
        can_nang_min: null,
        can_nang_max: null,
        vong_nguc: null,
        vong_eo: null,
        ghi_chu: null,
      },
    ]);
  };

  const updateSizeGuide = (
    index: number,
    field: keyof AdminProductSizeGuide,
    value: string | number | null
  ) => {
    setSizeGuides((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index
          ? { ...item, [field]: value }
          : item
      )
    );
  };

  const removeSizeGuide = (index: number) => {
    setSizeGuides((current) =>
      current.filter((_, itemIndex) => itemIndex !== index)
    );
  };

  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setError("");

    if (!tenSp.trim() || !maDm || !gia) {
      setError("Vui lòng nhập tên, danh mục và giá sản phẩm.");
      return;
    }

    if (!variants.length) {
      setError("Sản phẩm cần có ít nhất một biến thể.");
      return;
    }

    const invalidVariant = variants.some(
      (variant) =>
        !variant.ma_mau ||
        !variant.ma_size ||
        !variant.sku.trim()
    );

    if (invalidVariant) {
      setError("Vui lòng nhập đầy đủ màu sắc, kích thước và SKU.");
      return;
    }

    const duplicatedVariant = variants.some((variant, index) =>
      variants.some(
        (other, otherIndex) =>
          index !== otherIndex &&
          variant.ma_mau === other.ma_mau &&
          variant.ma_size === other.ma_size
      )
    );

    if (duplicatedVariant) {
      setError("Không được tạo hai biến thể trùng màu sắc và kích thước.");
      return;
    }

    if (sizeGuides.some(guide => !variants.some(v => Number(v.ma_size) === Number(guide.ma_size)))) {
      setError("Bảng size phải thuộc kích thước của biến thể sản phẩm.");
      return;
    }

    const invalidSizeGuide = sizeGuides.some(
      (item) =>
        !item.ma_size ||
        Number(item.ma_size) <= 0
    );

    if (invalidSizeGuide) {
      setError("Vui lòng chọn kích thước cho tất cả dòng trong bảng size tư vấn.");
      return;
    }

    const duplicatedSizeGuide = sizeGuides.some((item, index) =>
      sizeGuides.some(
        (other, otherIndex) =>
          index !== otherIndex &&
          Number(item.ma_size) === Number(other.ma_size)
      )
    );

    if (duplicatedSizeGuide) {
      setError("Không được tạo hai dòng tư vấn trùng kích thước.");
      return;
    }

    const invalidSizeRange = sizeGuides.some((item) => {
      const heightMin = item.chieu_cao_min;
      const heightMax = item.chieu_cao_max;
      const weightMin = item.can_nang_min;
      const weightMax = item.can_nang_max;

      return (
        (heightMin !== null && heightMin !== "" &&
          heightMax !== null && heightMax !== "" &&
          Number(heightMin) > Number(heightMax)) ||
        (weightMin !== null && weightMin !== "" &&
          weightMax !== null && weightMax !== "" &&
          Number(weightMin) > Number(weightMax))
      );
    });

    if (invalidSizeRange) {
      setError("Giá trị tối thiểu không được lớn hơn giá trị tối đa.");
      return;
    }

    const originalPrice = Number(gia);
    const salePrice = giaKhuyenMai.trim()
    ? Number(giaKhuyenMai)
    : null;

    if (!Number.isFinite(originalPrice) || originalPrice <= 0) {
    setError("Giá bán phải là số lớn hơn 0.");
    return;
    }

    if (
    salePrice !== null &&
    (!Number.isFinite(salePrice) ||
        salePrice <= 0 ||
        salePrice >= originalPrice)
    ) {
    setError("Giá khuyến mãi phải lớn hơn 0 và nhỏ hơn giá bán.");
    return;
    }

    try {
      setSubmitting(true);

      const formData = new FormData();

      formData.append("ten_sp", tenSp.trim());
      formData.append("slug", createSlug(tenSp));
      formData.append("ma_dm", maDm);
      formData.append("ma_thuong_hieu", maThuongHieu);
      formData.append("ma_chat_lieu", maChatLieu);
      formData.append("ma_phong_cach", maPhongCach);
      formData.append("mo_ta", moTa);
      formData.append("huong_dan_bao_quan", huongDanBaoQuan);
      formData.append("gia", String(originalPrice));
      formData.append("gia_khuyen_mai", salePrice !== null ? String(salePrice) : "");
      formData.append("trang_thai", trangThai);
      formData.append("variants", JSON.stringify(variants.map(({ original_stock, stock_version, so_luong_ton, ...variant }) =>
        variant.ma_bien_the == null ? { ...variant, so_luong_ton }
          : so_luong_ton === original_stock ? variant : { ...variant, so_luong_ton, stock_version })));
      if (productId) formData.append("removedStockVersions", JSON.stringify(Object.entries(removedStockVersions)));
      formData.append("sizeGuide", JSON.stringify(sizeGuides));
      formData.append(
      "existingImageIds",
      JSON.stringify(existingImages.map((image) => image.ma_anh))
      );

      formData.append("imageUrls", JSON.stringify(imageUrls));
      const mainImagePayload = mainImage
        ? {
            type: mainImage.type,
            ...(mainImage.type === "existing" && {
              id: mainImage.id,
            }),
            ...(mainImage.type === "url" && {
              url: mainImage.url,
            }),
            ...(mainImage.type === "file" && {
              fileIndex: images.indexOf(mainImage.file!),
            }),
          }
        : null;

      formData.append(
        "mainImage",
        JSON.stringify(mainImagePayload)
      );

      images.forEach((image) => {
      formData.append("images", image);
      });
      console.log("Ảnh URL mới:", imageUrls);
      console.log("Ảnh cũ được giữ:", existingImages);
      console.log("Ảnh upload:", images);

      console.log("FormData imageUrls:", formData.get("imageUrls"));
      console.log("FormData existingImageIds:", formData.get("existingImageIds"));
      console.log("FormData images:", formData.getAll("images"));
      if (productId) {
        await updateProduct(productId, formData);
        } else {
        await createProduct(formData);
        }

        onSuccess();
    } catch (error: unknown) {
        if (axios.isAxiosError(error)) {
          if (error.response?.data?.code === "STOCK_VERSION_CONFLICT") setStockChanged(true);
          console.error("Status:", error.response?.status);
          console.error("Response:", error.response?.data);

          setError(
            error.response?.data?.message ||
            error.message ||
            "Có lỗi xảy ra."
          );
        } else {
          console.error("Lỗi cập nhật sản phẩm:", error);
          setError("Có lỗi xảy ra khi lưu sản phẩm.");
        }
      } finally {
        setSubmitting(false);
      }
  };

  if (loadingOptions) {
    return (
      <div className="product-modal-overlay">
        <div className="product-modal-loading">
          <LoaderCircle className="spin" size={28} />
          <span>Đang tải dữ liệu biểu mẫu...</span>
        </div>
      </div>
    );
  }

  if (!options) {
    return (
      <div className="product-modal-overlay">
        <div className="product-modal-loading">
          <p>{error || "Không thể tải dữ liệu biểu mẫu."}</p>
          <button type="button" onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>
    );
  }

  const reloadStock = async () => {
    if (!productId) return;
    setSubmitting(true);
    try {
      const product = await getAdminProductById(productId);
      const latest = new Map(product.variants.map(variant => [variant.ma_bien_the, variant]));
      const known = new Set([...variants.flatMap(variant => variant.ma_bien_the == null ? [] : [String(variant.ma_bien_the)]),
        ...Object.keys(removedStockVersions)]);
      if (latest.size !== known.size || [...latest.keys()].some(id => !known.has(String(id)))) {
        setError("Danh sách biến thể vừa thay đổi. Hãy mở lại biểu mẫu trước khi lưu.");
        return;
      }
      const restored = product.variants.filter(variant => Object.hasOwn(removedStockVersions, String(variant.ma_bien_the))).map(formVariant);
      setRemovedStockVersions({});
      setVariants(current => [...current.map(variant => {
        const stock = variant.ma_bien_the == null ? undefined : latest.get(variant.ma_bien_the);
        return stock ? { ...variant, so_luong_ton: stock.so_luong_ton, original_stock: stock.so_luong_ton,
          stock_version: stock.stock_version } : variant;
      }), ...restored]);
      setStockChanged(false);
      setError(restored.length ? "Đã tải tồn kho mới. Hãy kiểm tra lại các biến thể bạn muốn loại bỏ." : "");
    } catch {
      setError("Không thể tải tồn kho hiện tại. Vui lòng thử lại.");
    } finally { setSubmitting(false); }
  };

  return (
    <div className="product-modal-overlay" onMouseDown={onClose}>
      <div
        className="product-modal"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="product-modal-header">
          <div>
            <span className="admin-eyebrow">EVA MANAGEMENT</span>
            <h2>{productId ? "Chỉnh sửa sản phẩm" : "Thêm sản phẩm mới"}</h2>
            <p>Điền thông tin để tạo sản phẩm trong cửa hàng.</p>
          </div>

          <button
            type="button"
            className="product-modal-close"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X size={21} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="product-modal-body">
            <section className="product-form-section">
              <h3>Thông tin cơ bản</h3>

              <div className="product-form-grid">
                <label className="product-form-field full">
                  <span>Tên sản phẩm *</span>
                  <input
                    value={tenSp}
                    onChange={(event) => setTenSp(event.target.value)}
                    placeholder="Ví dụ: Áo sơ mi nữ thanh lịch"
                    required
                  />
                </label>

                <label className="product-form-field">
                  <span>Danh mục *</span>

                  <select
                    value={maDm}
                    onChange={(event) => setMaDm(event.target.value)}
                    required
                  >
                    <option value="">Chọn danh mục</option>

                    {options.categories.map((item) => (
                      <option key={item.ma_dm} value={item.ma_dm}>
                        {item.ten_dm}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="product-add-new-btn"
                    disabled={creatingOption || submitting}
                    onClick={() => void handleQuickAdd("category")}
                  >
                    <Plus size={14} />
                    Thêm danh mục mới
                  </button>
                </label>

                <label className="product-form-field">
                  <span>Thương hiệu</span>
                  <select
                    value={maThuongHieu}
                    onChange={(event) =>
                      setMaThuongHieu(event.target.value)
                    }
                  >
                    <option value="">Không chọn</option>
                    {options.brands.map((item) => (
                      <option
                        key={item.ma_thuong_hieu}
                        value={item.ma_thuong_hieu}
                      >
                        {item.ten_thuong_hieu}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="product-add-new-btn"
                    disabled={creatingOption || submitting}
                    onClick={() => void handleQuickAdd("brand")}
                  >
                    <Plus size={14} />
                    Thêm thương hiệu mới
                  </button>
                </label>
                

                <label className="product-form-field">
                  <span>Chất liệu</span>
                  <select
                    value={maChatLieu}
                    onChange={(event) =>
                      setMaChatLieu(event.target.value)
                    }
                  >
                    <option value="">Không chọn</option>
                    {options.materials.map((item) => (
                      <option
                        key={item.ma_chat_lieu}
                        value={item.ma_chat_lieu}
                      >
                        {item.ten_chat_lieu}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="product-add-new-btn"
                    disabled={creatingOption || submitting}
                    onClick={() => void handleQuickAdd("material")}
                  >
                    <Plus size={14} />
                    Thêm chất liệu mới
                  </button>
                </label>
                

                <label className="product-form-field">
                  <span>Phong cách</span>
                  <select
                    value={maPhongCach}
                    onChange={(event) =>
                      setMaPhongCach(event.target.value)
                    }
                  >
                    <option value="">Không chọn</option>
                    {options.styles.map((item) => (
                      <option
                        key={item.ma_phong_cach}
                        value={item.ma_phong_cach}
                      >
                        {item.ten_phong_cach}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="product-add-new-btn"
                    disabled={creatingOption || submitting}
                    onClick={() => void handleQuickAdd("style")}
                  >
                    <Plus size={14} />
                    Thêm phong cách mới
                  </button>
                </label>

                

                <label className="product-form-field full">
                  <span>Mô tả sản phẩm</span>
                  <textarea
                    rows={4}
                    value={moTa}
                    onChange={(event) => setMoTa(event.target.value)}
                    placeholder="Mô tả đặc điểm và thông tin sản phẩm..."
                  />
                </label>

                <label className="product-form-field full">
                  <span>Hướng dẫn bảo quản</span>
                  <textarea
                    rows={3}
                    value={huongDanBaoQuan}
                    onChange={(event) =>
                      setHuongDanBaoQuan(event.target.value)
                    }
                    placeholder="Hướng dẫn giặt, phơi và bảo quản..."
                  />
                </label>
              </div>
            </section>

            <section className="product-form-section">
              <h3>Giá bán và trạng thái</h3>

              <div className="product-form-grid">
                <label className="product-form-field">
                  <span>Giá bán (VNĐ) *</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={gia}
                    onChange={(event) => setGia(event.target.value)}
                    placeholder="Ví dụ: 350000"
                    required
                  />
                </label>

                <label className="product-form-field">
                  <span>Giá khuyến mãi (VNĐ)</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={giaKhuyenMai}
                    onChange={(event) =>
                      setGiaKhuyenMai(event.target.value)
                    }
                    placeholder="Để trống nếu không giảm giá"
                  />
                </label>

                <label className="product-form-field">
                  <span>Trạng thái</span>
                  <select
                    value={trangThai}
                    onChange={(event) =>
                      setTrangThai(event.target.value)
                    }
                  >
                    <option value="NEW">Mới</option>
                    <option value="ON_SALE">Đang kinh doanh</option>
                    <option value="OUT_OF_STOCK">Hết hàng</option>
                    <option value="HIDDEN">Ẩn sản phẩm</option>
                  </select>
                </label>
              </div>
            </section>

            <section className="product-form-section">
                <h3>Hình ảnh sản phẩm</h3>

                <p className="product-form-hint">
                    Tối đa 10 ảnh. Có thể tải ảnh từ máy tính hoặc nhập URL ảnh online.
                </p>

                {/* Upload ảnh từ máy tính */}
                <label className="product-image-upload">
                    <ImagePlus size={25} />
                    <span>Chọn hình ảnh từ máy tính</span>
                    <small>JPG, PNG, WEBP – tối đa 5MB/ảnh</small>

                    <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={handleImageChange}
                    hidden
                    />
                </label>

                {/* Nhập URL ảnh */}
                <div className="product-image-url">
                    <label className="product-form-field">
                    <span>Hoặc nhập URL ảnh online</span>

                    <input
                        type="url"
                        value={imageUrlInput}
                        onChange={(event) => setImageUrlInput(event.target.value)}
                        onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            addImageUrl();
                        }
                        }}
                        placeholder="https://example.com/product-image.jpg"
                    />
                    </label>

                    <button
                    type="button"
                    className="product-add-variant"
                    onClick={addImageUrl}
                    >
                    <Plus size={16} />
                    Thêm URL
                    </button>
                </div>

                {/* Danh sách ảnh */}
                {(
                    existingImages.length > 0 ||
                    images.length > 0 ||
                    imageUrls.length > 0
                ) && (
                    <div className="product-image-list">

                    {/* Ảnh đã có trong database */}
                    {existingImages.map((image) => {
                        const imageUrl = image.url_anh.startsWith("http")
                        ? image.url_anh
                        : `http://localhost:3000${image.url_anh}`;

                        return (
                        <div
                            className="product-image-item"
                            key={`old-${image.ma_anh}`}
                        >
                            <img
                            src={imageUrl}
                            alt="Ảnh sản phẩm"
                            onError={(event) => {
                                event.currentTarget.style.opacity = "0.3";
                            }}
                            />

                            {isMainImage({
                              type: "existing",
                              id: image.ma_anh,
                            }) && <span>Ảnh đại diện</span>}

                            <button
                              type="button"
                              className="product-image-main-button"
                              onClick={() =>
                                selectMainImage({
                                  type: "existing",
                                  id: image.ma_anh,
                                })
                              }
                            >
                              {isMainImage({
                                type: "existing",
                                id: image.ma_anh,
                              })
                                ? "Đang chọn"
                                : "Chọn làm đại diện"}
                            </button>

                            <button
                            type="button"
                            onClick={() => removeExistingImage(image.ma_anh)}
                            aria-label="Xóa ảnh"
                            >
                            <X size={15} />
                            </button>
                        </div>
                        );
                    })}

                    {/* Ảnh URL mới */}
                    {imageUrls.map((url, index) => (
                        <div
                        className="product-image-item"
                        key={`url-${index}`}
                        >
                        <img
                            src={url}
                            alt="Ảnh sản phẩm mới"
                            onError={(event) => {
                            event.currentTarget.style.opacity = "0.3";
                            }}
                        />

                        {isMainImage({ type: "url", url }) && (
                          <span>Ảnh đại diện</span>
                        )}

                        <button
                          type="button"
                          className="product-image-main-button"
                          onClick={() =>
                            selectMainImage({
                              type: "url",
                              url,
                            })
                          }
                        >
                          {isMainImage({ type: "url", url })
                            ? "Đang chọn"
                            : "Chọn làm đại diện"}
                        </button>

                        <button
                            type="button"
                            onClick={() => removeImageUrl(index)}
                            aria-label="Xóa ảnh"
                        >
                            <X size={15} />
                        </button>
                        </div>
                    ))}

                    {/* Ảnh upload từ máy */}
                    {images.map((image, index) => (
                        <div
                        className="product-image-item"
                        key={`${image.name}-${index}`}
                        >
                        <img
                            src={URL.createObjectURL(image)}
                            alt={image.name}
                        />

                        {isMainImage({ type: "file", file: image }) && (
                          <span>Ảnh đại diện</span>
                        )}

                        <button
                          type="button"
                          className="product-image-main-button"
                          onClick={() =>
                            selectMainImage({
                              type: "file",
                              file: image,
                            })
                          }
                        >
                          {isMainImage({ type: "file", file: image })
                            ? "Đang chọn"
                            : "Chọn làm đại diện"}
                        </button>

                        <button
                            type="button"
                            onClick={() => removeImage(index)}
                            aria-label="Xóa ảnh"
                        >
                            <X size={15} />
                        </button>
                        </div>
                    ))}
                    </div>
                )}
                </section>

     <VariantMatrixSection
        options={options}
        variants={variants}
        selectedColorsForGen={selectedColorsForGen}
        selectedSizesForGen={selectedSizesForGen}
        genDefaultStock={genDefaultStock}
        onToggleColorForGen={(colorId) =>
          setSelectedColorsForGen((prev) =>
            prev.includes(colorId)
              ? prev.filter((id) => id !== colorId)
              : [...prev, colorId]
          )
        }
        onToggleSizeForGen={(sizeId) =>
          setSelectedSizesForGen((prev) =>
            prev.includes(sizeId)
              ? prev.filter((id) => id !== sizeId)
              : [...prev, sizeId]
          )
        }
        onChangeGenDefaultStock={setGenDefaultStock}
        onGenerateVariants={handleGenerateVariants}
        onAddVariant={addVariant}
        onUpdateVariant={updateVariant}
        onRemoveVariant={removeVariant}
      />
            
            <section className="product-form-section">
              <div className="product-variant-heading">
                <div>
                  <h3>Bảng size tư vấn</h3>
                  <p className="product-form-hint">
                    Nhập thông số cơ thể tương ứng với từng size để chatbot
                    có thể tư vấn kích thước phù hợp cho khách hàng.
                  </p>
                </div>

                <button
                  type="button"
                  className="product-add-variant"
                  onClick={addSizeGuide}
                >
                  <Plus size={16} />
                  Thêm size
                </button>
              </div>

              {sizeGuides.length === 0 ? (
                <p className="product-form-hint">
                  Chưa có dữ liệu tư vấn size. Bạn có thể thêm bảng size
                  nếu muốn chatbot tư vấn kích thước cho sản phẩm này.
                </p>
              ) : (
                <div className="product-size-guide-list">
                  {sizeGuides.map((item, index) => (
                    <div className="product-size-guide-row" key={index}>
                      <div className="product-variant-number">
                        {index + 1}
                      </div>

                      <label className="product-form-field">
                        <span>Kích thước *</span>
                        <select
                          value={item.ma_size || ""}
                          onChange={(event) => {
                            const selected = options.sizes.find(
                              (size) =>
                                Number(size.ma_size) === Number(event.target.value)
                            );

                            updateSizeGuide(
                              index,
                              "ma_size",
                              selected ? Number(selected.ma_size) : 0
                            );

                            updateSizeGuide(
                              index,
                              "ten_size",
                              selected?.ten_size || ""
                            );
                          }}
                          required
                        >
                          <option value="">Chọn size</option>
                          {options.sizes.filter(size => variants.some(v => Number(v.ma_size) === Number(size.ma_size)) || Number(item.ma_size) === Number(size.ma_size)).map((size) => (
                            <option
                              key={size.ma_size}
                              value={size.ma_size}
                              disabled={sizeGuides.some(
                                (guide, guideIndex) =>
                                  guideIndex !== index &&
                                  Number(guide.ma_size) === Number(size.ma_size)
                              )}
                            >
                              {size.ten_size}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="product-form-field">
                        <span>Chiều cao từ (cm)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={item.chieu_cao_min ?? ""}
                          onChange={(event) =>
                            updateSizeGuide(
                              index,
                              "chieu_cao_min",
                              event.target.value === "" ? null : event.target.value
                            )
                          }
                          placeholder="Ví dụ: 150"
                        />
                      </label>

                      <label className="product-form-field">
                        <span>Chiều cao đến (cm)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={item.chieu_cao_max ?? ""}
                          onChange={(event) =>
                            updateSizeGuide(
                              index,
                              "chieu_cao_max",
                              event.target.value === "" ? null : event.target.value
                            )
                          }
                          placeholder="Ví dụ: 160"
                        />
                      </label>

                      <label className="product-form-field">
                        <span>Cân nặng từ (kg)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={item.can_nang_min ?? ""}
                          onChange={(event) =>
                            updateSizeGuide(
                              index,
                              "can_nang_min",
                              event.target.value === "" ? null : event.target.value
                            )
                          }
                          placeholder="Ví dụ: 40"
                        />
                      </label>

                      <label className="product-form-field">
                        <span>Cân nặng đến (kg)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={item.can_nang_max ?? ""}
                          onChange={(event) =>
                            updateSizeGuide(
                              index,
                              "can_nang_max",
                              event.target.value === "" ? null : event.target.value
                            )
                          }
                          placeholder="Ví dụ: 50"
                        />
                      </label>

                      <label className="product-form-field">
                        <span>Vòng ngực (cm)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={item.vong_nguc ?? ""}
                          onChange={(event) =>
                            updateSizeGuide(
                              index,
                              "vong_nguc",
                              event.target.value === "" ? null : event.target.value
                            )
                          }
                          placeholder="Không bắt buộc"
                        />
                      </label>

                      <label className="product-form-field">
                        <span>Vòng eo (cm)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={item.vong_eo ?? ""}
                          onChange={(event) =>
                            updateSizeGuide(
                              index,
                              "vong_eo",
                              event.target.value === "" ? null : event.target.value
                            )
                          }
                          placeholder="Không bắt buộc"
                        />
                      </label>

                      <label className="product-form-field">
                        <span>Ghi chú</span>
                        <input
                          value={item.ghi_chu ?? ""}
                          onChange={(event) =>
                            updateSizeGuide(
                              index,
                              "ghi_chu",
                              event.target.value || null
                            )
                          }
                          placeholder="Ví dụ: Form rộng"
                        />
                      </label>

                      <button
                        type="button"
                        className="product-remove-variant"
                        onClick={() => removeSizeGuide(index)}
                        title="Xóa size tư vấn"
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {error && (
              <div className="product-form-error">
                {error}
                {stockChanged && <button type="button" disabled={submitting} onClick={() => void reloadStock()}>Tải tồn kho mới</button>}
              </div>
            )}
          </div>

          <div className="product-modal-footer">
            <button
              type="button"
              className="product-cancel-button"
              onClick={onClose}
              disabled={submitting}
            >
              Đóng
            </button>

            <button
              type="submit"
              className="product-submit-button"
              disabled={submitting || creatingOption || stockChanged}
            >
              {submitting ? (
                <>
                  <LoaderCircle className="spin" size={17} />
                  Đang lưu...
                </>
              ) : (
                <>
                  <Upload size={17} />
                    {productId ? "Cập nhật sản phẩm" : "Lưu sản phẩm"}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ProductFormModal;
