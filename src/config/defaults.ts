import type { AdminRecord, Question, Topic } from '../types/game';

export const DEFAULT_BACKGROUNDS: { id: string; label: string; url: string }[] = [
  {
    id: 'stage',
    label: 'Sân khấu ngọc lục bảo',
    url: '/src/assets/images/bg_emerald_stage_1797640866360.jpg',
  },
  {
    id: 'bamboo',
    label: 'Sân tre đèn lồng',
    url: '/src/assets/images/bg_bamboo_lantern_1797640865677.jpg',
  },
  {
    id: 'lacquer',
    label: 'Sơn mài dát vàng',
    url: '/src/assets/images/bg_royal_lacquer_1797640865982.jpg',
  },
  {
    id: 'lotus',
    label: 'Đầm sen hoàng hôn',
    url: '/src/assets/images/bg_lotus_twilight_1797640865278.jpg',
  },
  {
    id: 'library',
    label: 'Phòng đọc cổ điển',
    url: '/src/assets/images/bg_library_studio_1797640866153.jpg',
  },
];

export const DEFAULT_TOPICS: Topic[] = [
  {
    id: 'ghep-chu',
    name: 'Ghép chữ',
    defaultSelected: true,
    createdAt: 1700000001000,
  },
  {
    id: 'ca-dao-tuc-ngu',
    name: 'Ca dao tục ngữ',
    defaultSelected: true,
    createdAt: 1700000002000,
  },
  {
    id: 'hoa-qua',
    name: 'Hoa quả',
    defaultSelected: true,
    createdAt: 1700000003000,
  },
  {
    id: 'thu-cung',
    name: 'Thú cưng',
    defaultSelected: true,
    createdAt: 1700000004000,
  },
];

export const STARTER_QUESTIONS: Question[] = [
  {
    id: 'seed-1',
    text: 'Ghép từ từ các chữ gợi ý sau: M/A/I/M/A/I',
    topicId: 'ghep-chu',
    topicName: 'Ghép chữ',
    answers: ['Mỉa mai', 'Mai mai'],
    createdAt: 1700000101000,
  },
  {
    id: 'seed-2',
    text: 'Ghép từ từ các chữ gợi ý sau: H/O/A/H/Ồ/N/G',
    topicId: 'ghep-chu',
    topicName: 'Ghép chữ',
    answers: ['Hoa hồng'],
    createdAt: 1700000102000,
  },
  {
    id: 'seed-3',
    text: 'Ghép từ từ các chữ gợi ý sau: Đ/Ồ/N/G/H/Ồ',
    topicId: 'ghep-chu',
    topicName: 'Ghép chữ',
    answers: ['Đồng hồ'],
    createdAt: 1700000103000,
  },
  {
    id: 'seed-4',
    text: 'Điền từ còn thiếu vào câu tục ngữ sau: Có công mài sắt có ngày nên ....?',
    topicId: 'ca-dao-tuc-ngu',
    topicName: 'Ca dao tục ngữ',
    answers: ['Kim'],
    createdAt: 1700000104000,
  },
  {
    id: 'seed-5',
    text: 'Sắp xếp các từ sau để có 1 câu tục ngữ hoàn chỉnh? Ăn/Bát/Cháo/Đá',
    topicId: 'ca-dao-tuc-ngu',
    topicName: 'Ca dao tục ngữ',
    answers: ['Ăn cháo đá bát'],
    createdAt: 1700000105000,
  },
  {
    id: 'seed-6',
    text: 'Điền từ còn thiếu: Gần mực thì đen, gần đèn thì ....?',
    topicId: 'ca-dao-tuc-ngu',
    topicName: 'Ca dao tục ngữ',
    answers: ['Sáng', 'Rạng'],
    createdAt: 1700000106000,
  },
  {
    id: 'seed-7',
    text: 'Ghép chữ để tìm tên một loại quả nhiệt đới: S/Ầ/U/R/I/Ê/N/G',
    topicId: 'hoa-qua',
    topicName: 'Hoa quả',
    answers: ['Sầu riêng'],
    createdAt: 1700000107000,
  },
  {
    id: 'seed-8',
    text: 'Quả gì vỏ đỏ ruột trắng có hạt đen li ti, tên gọi nghe như tên loài rồng?',
    topicId: 'hoa-qua',
    topicName: 'Hoa quả',
    answers: ['Thanh long', 'Quả thanh long'],
    createdAt: 1700000108000,
  },
  {
    id: 'seed-9',
    text: 'Loài thú cưng nào nổi tiếng với câu nói "trung thành nhất với con người"?',
    topicId: 'thu-cung',
    topicName: 'Thú cưng',
    answers: ['Chó', 'Con chó', 'Cún', 'Cún cưng'],
    createdAt: 1700000109000,
  },
  {
    id: 'seed-10',
    text: 'Ghép chữ tìm tên một loài mèo cảnh lông xù: M/È/O/B/A/T/Ư',
    topicId: 'thu-cung',
    topicName: 'Thú cưng',
    answers: ['Mèo Ba Tư'],
    createdAt: 1700000110000,
  },
];

/**
 * Default admin record stores only salted SHA-256 digests so initial credentials
 * never appear in plaintext anywhere in the repository.
 */
export const DEFAULT_ADMIN_RECORD: AdminRecord = {
  salt: 'gdcp-v1-salt-9488',
  phoneHash: 'e60286a9951ddf3a2e4a45a92e83a917614674af32721885c2ca7f8915e49721',
  passwordHash: 'ea4e80e4b7939637d36efaee08074556c8c217a00d4d382597d8493305fa13d2',
  updatedAt: 1700000000000,
};

export const FIRESTORE_RULES_TEMPLATE = `rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    // Đọc và ghi cho chủ đề trò chơi
    match /topics/{topicId} {
      allow read, write: if true;
    }

    // Đọc và ghi cho ngân hàng câu hỏi
    match /questions/{questionId} {
      allow read, write: if true;
    }

    // Lưu thông tin admin đã băm (SHA-256 + salt)
    match /settings/{docId} {
      allow read, write: if true;
    }

    // Từ chối các đường dẫn khác
    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;
