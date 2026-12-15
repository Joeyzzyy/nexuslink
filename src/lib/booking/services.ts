/**
 * 服務預約：服務項配置（前後台共用，保持單一數據源）。
 *
 * 價格按業務價目表（HKD）：
 *   接機 $300（只設 11:00 / 15:00 兩個接機時段）、驗身+接機 $550、
 *   上門辦理離職交接 $1000（車費實報實銷）、印尼護士上門培訓 $500/小時起、
 *   在職培訓 $100/小時（4 小時起計）、外傭短期宿舍 $100/晚。
 */

export interface ServiceField {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "datetime-local" | "textarea" | "select";
  required?: boolean;
  placeholder?: string;
  /** type 為 number 時的最小值（如小時數 4 小時起計） */
  min?: number;
  /** type 為 select 時的可選值（後端校驗只接受這些值） */
  options?: string[];
}

export interface ServiceItem {
  key: string;
  label: string;
  description: string;
  image: string;
  /** 包含項目說明（詳情展示用） */
  includes: string[];
  /** 單次價格（HKD；1 張套票 = 1 次/1 單位服務） */
  priceHkd: number;
  /** 計價單位鍵（對應 i18n services.units；缺省顯示「/ 次」） */
  priceUnit?: "perHourFrom" | "perHourMin4" | "hr" | "perNight";
  /** 服務專屬欄位（通用聯絡欄位之外） */
  fields: ServiceField[];
}

/** 接機欄位（有 flightNo 即視為接機類服務：機票/行程單必傳） */
const PICKUP_FIELDS: ServiceField[] = [
  {
    key: "flightNo",
    label: "航班編號",
    type: "text",
    required: true,
    placeholder: "請輸入航班編號",
  },
  {
    key: "arrivalDate",
    label: "抵達日期",
    type: "date",
    required: true,
  },
  {
    key: "pickupTime",
    label: "接機時間",
    type: "select",
    required: true,
    placeholder: "請選擇接機時段",
    options: ["上午 11:00", "下午 3:00"],
  },
  {
    key: "helperName",
    label: "外傭全名",
    type: "text",
    placeholder: "請輸入外傭全名",
  },
  {
    key: "helperPhone",
    label: "外傭電話",
    type: "text",
    placeholder: "例如：9123 4567",
  },
  {
    key: "arrivalTime",
    label: "到港時間",
    type: "text",
    placeholder: "15:30",
  },
];

/** 驗身欄位（陪同驗身類服務附加） */
const MEDICAL_FIELDS: ServiceField[] = [
  {
    key: "medicalDate",
    label: "期望驗身日期",
    type: "date",
    required: true,
  },
  {
    key: "medicalArea",
    label: "診所 / 地區偏好",
    type: "text",
    placeholder: "例如：旺角、灣仔指定診所",
  },
];

/** 培訓欄位（上門培訓類服務共用） */
const TRAINING_FIELDS: ServiceField[] = [
  {
    key: "trainDate",
    label: "期望培訓日期",
    type: "date",
    required: true,
  },
  {
    key: "trainTopic",
    label: "培訓內容",
    type: "text",
    placeholder: "例如：照顧嬰兒、煮中餐",
  },
];

export const SERVICES: ServiceItem[] = [
  {
    key: "pickup",
    label: "機場專人接送",
    description: "專員於指定時段（上午 11:00／下午 3:00）在香港國際機場接載外傭，安全送達指定僱傭中心或僱主地址。",
    image: "/assets/airport-pickup.webp",
    includes: [
      "實時追蹤航班動態，專員於指定時段接機",
      "安全送達指定僱傭中心或僱主地址",
      "接到外傭及送達後即時向貴公司報平安",
    ],
    priceHkd: 300,
    fields: PICKUP_FIELDS,
  },
  {
    key: "combo",
    label: "接機連陪同驗身",
    description: "指定時段機場接載並陪同前往合作體檢中心，完成後協助代叫車輛送往指定地址，體檢報告經 即時通訊 直發貴公司。",
    image: "/assets/pickup-medical-exam.webp",
    includes: [
      "指定時段機場接載並陪同前往合作體檢中心",
      "體檢完成後即時通知貴公司，並協助代叫車輛送往指定地址（車費自付）",
      "體檢報告電子檔經 即時通訊 直發貴公司跟進",
    ],
    priceHkd: 550,
    fields: [...PICKUP_FIELDS, ...MEDICAL_FIELDS],
  },
  {
    key: "settlement",
    label: "上門辦理離職交接",
    description: "專員準時上門協助辦理完約／離職交接，安全護送外傭離開並前往指定地點；陪同車費憑單實報實銷。",
    image: "/assets/settlement-handover.webp",
    includes: [
      "專員準時上門協助辦理完約／離職交接",
      "安全護送外傭離開並前往指定地點",
      "陪同車費憑單實報實銷，透明清晰",
    ],
    priceHkd: 1000,
    fields: [
      {
        key: "settleDate",
        label: "上門日期",
        type: "date",
        required: true,
      },
      {
        key: "settleAddress",
        label: "上門地址",
        type: "text",
        required: true,
        placeholder: "請輸入詳細地址",
      },
    ],
  },
  {
    key: "nurse-training",
    label: "印尼護士上門培訓",
    description: "由具備香港註冊護士資格的印尼籍護士親自上門，以母語一對一指導照顧長者、嬰幼兒或特殊護理。",
    image: "/assets/indonesian-nurse-training.webp",
    includes: [
      "由具備香港註冊護士資格的印尼籍護士親自上門",
      "母語一對一指導照顧長者、嬰幼兒或特殊護理",
      "消除語言隔膜，大幅提升僱主滿意度",
    ],
    priceHkd: 500,
    priceUnit: "perHourFrom",
    fields: [
      ...TRAINING_FIELDS,
      {
        key: "hours",
        label: "小時數",
        type: "number",
        min: 1,
      },
    ],
  },
  {
    key: "onjob-training",
    label: "在職培訓",
    description: "由經驗導師以該外傭熟悉的母語或語言授課，教授中式烹飪、家居清潔及電器使用，4 小時起計。",
    image: "/assets/in-hk-training.webp",
    includes: [
      "由經驗導師以該外傭熟悉的母語或語言授課",
      "教授中式烹飪技巧、家居清潔流程及電器使用",
      "協助新手外傭快速適應香港家庭生活",
    ],
    priceHkd: 100,
    priceUnit: "hr",
    fields: [
      ...TRAINING_FIELDS,
      {
        key: "hours",
        label: "小時數",
        type: "number",
        min: 4,
      },
    ],
  },
  {
    key: "boarding",
    label: "外傭短期宿舍",
    description: "安全整潔的獨立床位及完善生活設施，專人管理日常秩序及門禁安全，適合剛抵港等待入屋或離職過渡期間入住。",
    image: "/assets/short-term-dormitory.webp",
    includes: [
      "環境整潔衛生，獨立床位及完善生活設施",
      "專人管理日常秩序及門禁安全",
      "適合剛抵港等待入屋或離職過渡期間入住",
    ],
    priceHkd: 100,
    priceUnit: "perNight",
    fields: [
      {
        key: "checkinDate",
        label: "入住日期",
        type: "date",
        required: true,
      },
      {
        key: "nights",
        label: "住宿晚數",
        type: "number",
        required: true,
        min: 1,
      },
    ],
  },
];

export function getService(key: string): ServiceItem | undefined {
  return SERVICES.find((s) => s.key === key);
}

/** 上傳限制（前後端共用）
 *  注意：檔案經 Vercel Function 中轉，請求體上限約 4.5MB，
 *  因此以「所有檔案合計 ≤4MB」為硬上限（留 0.5MB 給表單開銷）。 */
export const UPLOAD_LIMITS = {
  maxFiles: 5,
  maxFileSize: 4 * 1024 * 1024, // 單個 4MB
  maxTotalSize: 4 * 1024 * 1024, // 合計 4MB
  accept: ".jpg,.jpeg,.png,.pdf",
  acceptMime: ["image/jpeg", "image/png", "application/pdf"],
} as const;
