import type { DriverVehicle } from '@foodland/shared';
import scooterUrl from '../assets/driver-scooter.png';
import truckUrl from '../assets/driver-truck.png';

/**
 * Ảnh xe nhìn từ trên xuống, nền trong suốt (đã cắt sát, cao gấp đôi cỡ hiển thị cho nét trên màn hình độ phân giải cao).
 * `facing` là hướng đầu xe trong ảnh (độ, 0 = đầu xe hướng lên trên): xe máy đầu hướng lên, xe tải đầu (ca-bin) hướng xuống.
 */
export const VEHICLE_ICON: Record<
  DriverVehicle,
  { url: string; width: number; height: number; facing: number }
> = {
  motorbike: { url: scooterUrl, width: 24, height: 44, facing: 0 },
  car: { url: truckUrl, width: 24, height: 48, facing: 180 },
};
