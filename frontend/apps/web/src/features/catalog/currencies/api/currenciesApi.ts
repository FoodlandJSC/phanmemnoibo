import { exchangeRateFeedDb } from '@/mocks/exchangeRateFeedDb';
import { currenciesDb } from '@/mocks/otherCatalogsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const currenciesApi = { ...currenciesDb, fetchRate: exchangeRateFeedDb.fetch.bind(exchangeRateFeedDb) };
export { RATE_BANKS, type RateBank } from '@/mocks/exchangeRateFeedDb';
