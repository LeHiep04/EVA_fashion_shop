/**
 * [File]: ProductFormModal.tsx
 * [Khu vực]: Admin Modal
 * [Mô tả]: Modal thêm/sửa sản phẩm: upload 10 ảnh, tự sinh ma trận Màu×Size/SKU và bảng size tư vấn
 * [Hàm / Thành phần chính]: ProductFormModal, buildVariantSku, baseSku, colorObj, colorCode, sizeObj, sizeCode, resolvedVariants
 */
import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  X,
  Plus,
  Upload,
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
} from "../../services/productService";
import { createSlug } from "../../utils/text";
import {
  initialVariant,
  type MainImageTarget,
  type ProductFormModalProps,
  type ProductVariant,
} from "./product-form/types";
import ProductImagesSection from "./product-form/ProductImagesSection";
import VariantMatrixSection from "./product-form/VariantMatrixSection";
import SizeGuideSection from "./product-form/SizeGuideSection";

import "../styles/product-form.css";

function ProductFormModal({
  onClose,
  onSuccess,
  productId,
}: ProductFormModalProps) {
  const [options, setOptions] = useState<ProductOptions | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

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
  const [mainImage, setMainImage] = useState<MainImageTarget | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [sizeGuides, setSizeGuides] = useState<AdminProductSizeGuide[]>([]);

  // State cho việc chọn nhanh Màu, Size & Tồn kho (tự động đồng bộ biến thể)
  const [selectedColorsForGen, setSelectedColorsForGen] = useState<number[]>([]);
  const [selectedSizesForGen, setSelectedSizesForGen] = useState<number[]>([]);
  const [genDefaultStock, setGenDefaultStock] = useState<number>(100);
  const [skuBatchTag] = useState<string>(() => String(Date.now()).slice(-4));

  const buildVariantSku = (colorId: number, sizeId: number) => {
    const baseSku = (createSlug(tenSp) || "EVA")
      .replace(/-/g, "")
      .toUpperCase()
      .slice(0, 8);
    const colorObj = options?.colors.find(
      (c) => Number(c.ma_mau) === Number(colorId)
    );
    const colorCode = colorObj
      ? createSlug(colorObj.ten_mau).replace(/-/g, "").toUpperCase().slice(0, 3)
      : "CLR";
    const sizeObj = options?.sizes.find(
      (s) => Number(s.ma_size) === Number(sizeId)
    );
    const sizeCode = sizeObj ? sizeObj.ten_size.toUpperCase() : `S${sizeId}`;
    return `${baseSku}-${colorCode}${colorId}-${sizeCode}-${skuBatchTag}`;
  };

  // Luôn tính ra danh sách biến thể đồng bộ 100% với Màu + Size đang chọn
  const resolvedVariants = useMemo<ProductVariant[]>(() => {
    if (selectedColorsForGen.length === 0 || selectedSizesForGen.length === 0) {
      return variants.filter((v) => v.ma_mau && v.ma_size);
    }

    const existingMap = new Map<string, ProductVariant>();
    variants.forEach((v) => {
      if (v.ma_mau && v.ma_size) {
        existingMap.set(`${Number(v.ma_mau)}-${Number(v.ma_size)}`, v);
      }
    });

    const baseSku = (createSlug(tenSp) || "EVA")
      .replace(/-/g, "")
      .toUpperCase()
      .slice(0, 8);

    const list: ProductVariant[] = [];
    for (const colorId of selectedColorsForGen) {
      const colorObj = options?.colors.find(
        (c) => Number(c.ma_mau) === Number(colorId)
      );
      const colorCode = colorObj
        ? createSlug(colorObj.ten_mau).replace(/-/g, "").toUpperCase().slice(0, 3)
        : "CLR";

      for (const sizeId of selectedSizesForGen) {
        const key = `${Number(colorId)}-${Number(sizeId)}`;
        const existing = existingMap.get(key);
        if (existing) {
          list.push(existing);
        } else {
          const sizeObj = options?.sizes.find(
            (s) => Number(s.ma_size) === Number(sizeId)
          );
          const sizeCode = sizeObj ? sizeObj.ten_size.toUpperCase() : `S${sizeId}`;
          list.push({
            ma_mau: String(colorId),
            ma_size: String(sizeId),
            sku: `${baseSku}-${colorCode}${colorId}-${sizeCode}-${skuBatchTag}`,
            so_luong_ton: genDefaultStock >= 0 ? genDefaultStock : 0,
            gia_rieng: "",
          });
        }
      }
    }

    return list;
  }, [
    variants,
    selectedColorsForGen,
    selectedSizesForGen,
    genDefaultStock,
    options,
    tenSp,
    skuBatchTag,
  ]);

  const handleToggleColorForGen = (colorId: number) => {
    const idNum = Number(colorId);
    setSelectedColorsForGen((prev) =>
      prev.includes(idNum)
        ? prev.filter((id) => id !== idNum)
        : [...prev, idNum]
    );
    setError("");
  };

  const handleToggleSizeForGen = (sizeId: number) => {
    const idNum = Number(sizeId);
    setSelectedSizesForGen((prev) =>
      prev.includes(idNum)
        ? prev.filter((id) => id !== idNum)
        : [...prev, idNum]
    );
    setError("");
  };

  const handleChangeGenDefaultStock = (stock: number) => {
    setGenDefaultStock(stock);
    setVariants((current) =>
      current.map((v) => ({ ...v, so_luong_ton: stock }))
    );
  };

  // Hàm thêm nhanh danh mục, thương hiệu, chất liệu, phong cách
  const handleQuickAdd = async (type: "category" | "brand" | "material" | "style") => {
    const typeNames = {
      category: "Danh mục",
      brand: "Thương hiệu",
      material: "Chất liệu",
      style: "Phong cách",
    };

    const name = window.prompt(`Nhập tên ${typeNames[type]} mới muốn thêm:`);
    if (!name || !name.trim()) return;

    try {
      const cleanName = name.trim();
      const res = await quickCreateOption(type, cleanName);
      // Cập nhật lại options trong form (giữ lại giá trị vừa tạo với brand/material/style do lưu trực tiếp trên san_pham)
      const updatedOptions = await getProductOptions();

      if (type === "brand" && res.ma_thuong_hieu) {
        const numericId = Number(res.ma_thuong_hieu);
        if (!updatedOptions.brands.some((b) => Number(b.ma_thuong_hieu) === numericId)) {
          updatedOptions.brands = [...updatedOptions.brands, { ma_thuong_hieu: numericId, ten_thuong_hieu: cleanName }];
        }
        setMaThuongHieu(String(numericId));
      } else if (type === "material" && res.ma_chat_lieu) {
        const numericId = Number(res.ma_chat_lieu);
        if (!updatedOptions.materials.some((m) => Number(m.ma_chat_lieu) === numericId)) {
          updatedOptions.materials = [...updatedOptions.materials, { ma_chat_lieu: numericId, ten_chat_lieu: cleanName }];
        }
        setMaChatLieu(String(numericId));
      } else if (type === "style" && res.ma_phong_cach) {
        const numericId = Number(res.ma_phong_cach);
        if (!updatedOptions.styles.some((s) => Number(s.ma_phong_cach) === numericId)) {
          updatedOptions.styles = [...updatedOptions.styles, { ma_phong_cach: numericId, ten_phong_cach: cleanName }];
        }
        setMaPhongCach(String(numericId));
      } else if (type === "category" && res.ma_dm) {
        setMaDm(String(res.ma_dm));
      }

      setOptions(updatedOptions);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Không thể tạo mới thuộc tính.");
    }
  };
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

            const mappedVariants = product.variants.map((variant) => ({
              ma_bien_the: variant.ma_bien_the,
              ma_mau: String(variant.ma_mau),
              ma_size: String(variant.ma_size),
              sku: variant.sku,
              so_luong_ton: variant.so_luong_ton,
              gia_rieng:
                variant.gia_rieng !== null
                  ? String(variant.gia_rieng)
                  : "",
            }));

            setVariants(mappedVariants);
            setSelectedColorsForGen(
              Array.from(new Set(product.variants.map((v) => Number(v.ma_mau))))
            );
            setSelectedSizesForGen(
              Array.from(new Set(product.variants.map((v) => Number(v.ma_size))))
            );
            if (product.variants.length > 0) {
              setGenDefaultStock(Number(product.variants[0].so_luong_ton || 0));
            }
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
    const removedFile = images[index];
    const remaining = images.filter((_, imageIndex) => imageIndex !== index);
    setImages(remaining);
    if (mainImage?.type === "file" && mainImage.file === removedFile) {
      setMainImage(
        remaining.length > 0 ? { type: "file", file: remaining[0] } : null
      );
    }
  };
  const removeExistingImage = (imageId: number) => {
    const remaining = existingImages.filter((image) => image.ma_anh !== imageId);
    setExistingImages(remaining);
    if (mainImage?.type === "existing" && mainImage.id === imageId) {
      setMainImage(
        remaining.length > 0
          ? { type: "existing", id: remaining[0].ma_anh }
          : null
      );
    }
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
      const removedUrl = imageUrls[index];
      const remaining = imageUrls.filter((_, imageIndex) => imageIndex !== index);
      setImageUrls(remaining);
      if (mainImage?.type === "url" && mainImage.url === removedUrl) {
        setMainImage(
          remaining.length > 0 ? { type: "url", url: remaining[0] } : null
        );
      }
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
    setVariants([...resolvedVariants, { ...initialVariant }]);
  };

  const updateVariant = (
    index: number,
    field: keyof ProductVariant,
    value: string | number
  ) => {
    const next = resolvedVariants.map((variant, variantIndex) =>
      variantIndex === index ? { ...variant, [field]: value } : variant
    );
    setVariants(next);
  };

  const removeVariant = (index: number) => {
    const target = resolvedVariants[index];
    const next = resolvedVariants.filter((_, variantIndex) => variantIndex !== index);
    setVariants(next);
    if (target) {
      const remainingColors = Array.from(
        new Set(next.map((v) => Number(v.ma_mau)).filter(Boolean))
      );
      const remainingSizes = Array.from(
        new Set(next.map((v) => Number(v.ma_size)).filter(Boolean))
      );
      setSelectedColorsForGen(remainingColors);
      setSelectedSizesForGen(remainingSizes);
    }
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

  const autoFillSizeGuides = () => {
    if (!options) return;
    const standardSpecs: Record<
      string,
      {
        chieu_cao_min: number | null;
        chieu_cao_max: number | null;
        can_nang_min: number | null;
        can_nang_max: number | null;
        vong_nguc: number | null;
        vong_eo: number | null;
        ghi_chu: string;
      }
    > = {
      XS: { chieu_cao_min: 148, chieu_cao_max: 156, can_nang_min: 38, can_nang_max: 44, vong_nguc: 80, vong_eo: 62, ghi_chu: "Form gọn tôn dáng" },
      S: { chieu_cao_min: 152, chieu_cao_max: 160, can_nang_min: 43, can_nang_max: 50, vong_nguc: 84, vong_eo: 66, ghi_chu: "Form chuẩn vừa vặn" },
      M: { chieu_cao_min: 158, chieu_cao_max: 166, can_nang_min: 49, can_nang_max: 56, vong_nguc: 88, vong_eo: 70, ghi_chu: "Form chuẩn vừa vặn" },
      L: { chieu_cao_min: 162, chieu_cao_max: 171, can_nang_min: 55, can_nang_max: 63, vong_nguc: 92, vong_eo: 74, ghi_chu: "Form thoải mái" },
      XL: { chieu_cao_min: 166, chieu_cao_max: 176, can_nang_min: 62, can_nang_max: 72, vong_nguc: 96, vong_eo: 78, ghi_chu: "Form rộng thoải mái" },
      "35": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 22.0 - 22.5 cm" },
      "36": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 22.5 - 23.0 cm" },
      "37": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 23.0 - 23.5 cm" },
      "38": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 23.5 - 24.0 cm" },
      "39": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 24.0 - 24.5 cm" },
      "40": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 24.5 - 25.0 cm" },
      "41": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 25.0 - 25.5 cm" },
      "42": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 25.5 - 26.0 cm" },
      "43": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 26.0 - 26.5 cm" },
      FREESIZE: { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Vòng đầu 54 - 58 cm (có dây tăng giảm)" },
      "54-56CM": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Vòng đầu 54 - 56 cm (size S/M)" },
      "56-58CM": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Vòng đầu 56 - 58 cm (size M/L)" },
      "58-60CM": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Vòng đầu 58 - 60 cm (size L/XL)" },
    };

    const clothingDefaultNames = new Set(["XS", "S", "M", "L", "XL"]);
    const targetSizeIds =
      selectedSizesForGen.length > 0
        ? selectedSizesForGen
        : options.sizes
            .filter((s) => clothingDefaultNames.has(s.ten_size.trim().toUpperCase()))
            .map((s) => Number(s.ma_size));

    const existingIds = new Set(sizeGuides.map((g) => Number(g.ma_size)));
    const additions: AdminProductSizeGuide[] = [];

    for (const sizeId of targetSizeIds) {
      if (existingIds.has(sizeId)) continue;
      const sizeObj = options.sizes.find((s) => Number(s.ma_size) === sizeId);
      if (!sizeObj) continue;
      const spec = standardSpecs[sizeObj.ten_size.trim().toUpperCase()];
      additions.push({
        ma_size: sizeId,
        ten_size: sizeObj.ten_size,
        chieu_cao_min: spec?.chieu_cao_min ?? null,
        chieu_cao_max: spec?.chieu_cao_max ?? null,
        can_nang_min: spec?.can_nang_min ?? null,
        can_nang_max: spec?.can_nang_max ?? null,
        vong_nguc: spec?.vong_nguc ?? null,
        vong_eo: spec?.vong_eo ?? null,
        ghi_chu: spec?.ghi_chu ?? null,
      });
    }

    if (additions.length > 0) {
      setSizeGuides((current) => [...current, ...additions]);
    }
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

    const preparedVariants = resolvedVariants
      .filter((variant) => variant.ma_mau && variant.ma_size)
      .map((variant) => ({
        ...variant,
        sku:
          variant.sku.trim() ||
          buildVariantSku(Number(variant.ma_mau), Number(variant.ma_size)),
      }));

    if (!preparedVariants.length) {
      setError("Vui lòng chọn ít nhất 1 màu sắc và 1 kích thước cho sản phẩm.");
      return;
    }

    const duplicatedVariant = preparedVariants.some((variant, index) =>
      preparedVariants.some(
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
      formData.append("variants", JSON.stringify(preparedVariants));
      formData.append("sizeGuide", JSON.stringify(sizeGuides));
      formData.append(
      "existingImageIds",
      JSON.stringify(existingImages.map((image) => image.ma_anh))
      );

      formData.append("imageUrls", JSON.stringify(imageUrls));
      let mainImagePayload: {
        type: "existing" | "url" | "file";
        id?: number;
        url?: string;
        fileIndex?: number;
      } | null = null;

      if (mainImage?.type === "existing" && mainImage.id !== undefined) {
        if (existingImages.some((img) => img.ma_anh === mainImage.id)) {
          mainImagePayload = { type: "existing", id: mainImage.id };
        }
      } else if (mainImage?.type === "url" && mainImage.url) {
        if (imageUrls.includes(mainImage.url)) {
          mainImagePayload = { type: "url", url: mainImage.url };
        }
      } else if (mainImage?.type === "file" && mainImage.file) {
        const idx = images.indexOf(mainImage.file);
        if (idx >= 0) {
          mainImagePayload = { type: "file", fileIndex: idx };
        }
      }

      formData.append(
        "mainImage",
        JSON.stringify(mainImagePayload)
      );

      images.forEach((image) => {
        formData.append("images", image);
      });

      if (productId) {
        await updateProduct(productId, formData);
        } else {
        await createProduct(formData);
        }

        onSuccess();
    } catch (error: unknown) {
        if (axios.isAxiosError(error)) {
          console.error("Status:", error.response?.status);
          console.error("Response:", error.response?.data);

          const backendMsg = error.response?.data?.message;
          const backendDetail = error.response?.data?.detail;
          setError(
            backendDetail
              ? `${backendMsg || "Có lỗi xảy ra."} (${backendDetail})`
              : backendMsg || error.message || "Có lỗi xảy ra."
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
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>Danh mục *</span>
                    <button
                      type="button"
                      className="product-add-new-btn"
                      onClick={() => handleQuickAdd("category")}
                    >
                      <Plus size={12} /> Thêm mới
                    </button>
                  </div>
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
                </label>

                <label className="product-form-field">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>Thương hiệu</span>
                    <button
                      type="button"
                      className="product-add-new-btn"
                      onClick={() => handleQuickAdd("brand")}
                    >
                      <Plus size={12} /> Thêm mới
                    </button>
                  </div>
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
                </label>

                <label className="product-form-field">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>Chất liệu</span>
                    <button
                      type="button"
                      className="product-add-new-btn"
                      onClick={() => handleQuickAdd("material")}
                    >
                      <Plus size={12} /> Thêm mới
                    </button>
                  </div>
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
                </label>

                <label className="product-form-field">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>Phong cách</span>
                    <button
                      type="button"
                      className="product-add-new-btn"
                      onClick={() => handleQuickAdd("style")}
                    >
                      <Plus size={12} /> Thêm mới
                    </button>
                  </div>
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
                    type="text"
                    inputMode="numeric"
                    value={gia}
                    onChange={(event) => {
                      // Chỉ giữ lại số và không để số 0 ở đầu
                      const val = event.target.value.replace(/\D/g, "");
                      setGia(val ? String(Number(val)) : "");
                    }}
                    placeholder="Ví dụ: 350000"
                    required
                  />
                </label>

                <label className="product-form-field">
                  <span>Giá khuyến mãi (VNĐ)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={giaKhuyenMai}
                    onChange={(event) => {
                      const val = event.target.value.replace(/\D/g, "");
                      setGiaKhuyenMai(val ? String(Number(val)) : "");
                    }}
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
                  </select>
                </label>
              </div>
            </section>

            <ProductImagesSection
              existingImages={existingImages}
              imageUrls={imageUrls}
              images={images}
              imageUrlInput={imageUrlInput}
              onChangeImageUrlInput={setImageUrlInput}
              onImageFileChange={handleImageChange}
              onAddImageUrl={addImageUrl}
              onRemoveExistingImage={removeExistingImage}
              onRemoveImageUrl={removeImageUrl}
              onRemoveImageFile={removeImage}
              isMainImage={isMainImage}
              onSelectMainImage={selectMainImage}
            />

            <VariantMatrixSection
              options={options}
              variants={resolvedVariants}
              selectedColorsForGen={selectedColorsForGen}
              selectedSizesForGen={selectedSizesForGen}
              genDefaultStock={genDefaultStock}
              onToggleColorForGen={handleToggleColorForGen}
              onToggleSizeForGen={handleToggleSizeForGen}
              onChangeGenDefaultStock={handleChangeGenDefaultStock}
              onAddVariant={addVariant}
              onUpdateVariant={updateVariant}
              onRemoveVariant={removeVariant}
            />

            <SizeGuideSection
              options={options}
              sizeGuides={sizeGuides}
              onAddSizeGuide={addSizeGuide}
              onAutoFillSizeGuides={autoFillSizeGuides}
              onUpdateSizeGuide={updateSizeGuide}
              onRemoveSizeGuide={removeSizeGuide}
            />

            {error && (
              <div className="product-form-error">
                {error}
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
              disabled={submitting}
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