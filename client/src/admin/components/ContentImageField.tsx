import { useEffect, useState, type ChangeEvent } from "react";

const formats = ["image/jpeg", "image/png", "image/webp"];
const maxImageBytes = 5 * 1024 * 1024;

interface ImageFieldProps {
  name: string;
  label: string;
  source?: string;
  required?: boolean;
}

export default function ContentImageField({ name, label, source, required }: ImageFieldProps) {
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => () => {
    if (selected) URL.revokeObjectURL(selected);
  }, [selected]);

  const selectImage = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    let message = "";
    if (file && !formats.includes(file.type)) message = "Chỉ hỗ trợ ảnh JPG, PNG hoặc WEBP.";
    else if (file && file.size > maxImageBytes) message = "Ảnh không được vượt quá 5 MB.";
    input.setCustomValidity(message);
    if (message) input.reportValidity();
    setSelected(file && !message ? URL.createObjectURL(file) : null);
  };

  const preview = selected ?? source;
  return (
    <label className="admin-editor-image admin-editor-wide">
      <span>{label}</span>
      {preview && <img src={preview} alt={`Xem trước ${label.toLowerCase()}`} />}
      <input type="file" name={name} accept={formats.join(",")} required={required} onChange={selectImage} />
      <small>JPG, PNG hoặc WEBP · Tối đa 5 MB</small>
    </label>
  );
}
