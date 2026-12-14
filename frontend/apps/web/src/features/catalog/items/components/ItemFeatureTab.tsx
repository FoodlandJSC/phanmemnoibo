import type { ChangeEvent } from 'react';
import { Button, Form, Input, useAppApi } from '@/shared/ui';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/** Tab "5. Đặc tính, hình ảnh". */
export function ItemFeatureTab({ image, onImageChange }: { image: string; onImageChange: (image: string) => void }) {
  const { message } = useAppApi();

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    // [GIẢ ĐỊNH] Giới hạn 2 MB một ảnh.
    if (file.size > MAX_IMAGE_BYTES) {
      message.error('Ảnh lớn hơn 2 MB, hãy chọn ảnh nhỏ hơn.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => onImageChange(String(reader.result));
    reader.readAsDataURL(file);
  };

  return (
    <div className="item-features">
      <div className="item-features-text">
        <div>Đặc tính</div>
        <Form.Item name="features" noStyle>
          <Input.TextArea aria-label="Đặc tính" />
        </Form.Item>
      </div>
      <div className="item-features-image">
        <div>Hình ảnh</div>
        <label className="image-box">
          {image ? <img src={image} alt="Hình ảnh vật tư" /> : <span>Chọn hình ảnh...</span>}
          <input type="file" accept="image/*" hidden onChange={pick} />
        </label>
        {image && (
          <Button type="link" size="small" onClick={() => onImageChange('')}>
            Bỏ ảnh
          </Button>
        )}
      </div>
    </div>
  );
}
