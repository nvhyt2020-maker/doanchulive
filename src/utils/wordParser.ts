import mammoth from 'mammoth';
import type { ParsedQuestionDraft } from '../types/game';

/**
 * Extracts raw plain text from a Word (.docx) or plain text (.txt) file.
 */
export async function extractTextFromFile(file: File): Promise<string> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    return result.value || '';
  }
  if (lowerName.endsWith('.txt')) {
    return await file.text();
  }
  throw new Error('Chỉ hỗ trợ file Word (.docx) hoặc file văn bản (.txt).');
}

/**
 * Parses Vietnamese quiz blocks structured as:
 *
 * Câu 1. Ghép từ từ các chữ gợi ý sau: M/A/I/M/A/I
 * Chủ đề: Ghép chữ
 * Đáp án: Mỉa mai | Mai mai
 */
export function parseQuestionsFromText(rawText: string): ParsedQuestionDraft[] {
  const normalizedText = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!normalizedText) return [];

  // Split blocks starting at "Câu <number>." or "Câu <number>:"
  const rawLines = normalizedText.split('\n');
  const blocks: string[][] = [];
  let currentBlock: string[] = [];

  const questionStartPattern = /^câu\s*\d+\s*[.:)\-–]?\s*/i;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (questionStartPattern.test(trimmed)) {
      if (currentBlock.length > 0) {
        blocks.push(currentBlock);
      }
      currentBlock = [trimmed];
    } else if (currentBlock.length > 0) {
      currentBlock.push(trimmed);
    } else {
      // Allow single block without explicit "Câu 1." header if formatted cleanly
      currentBlock = [trimmed];
    }
  }

  if (currentBlock.length > 0) {
    blocks.push(currentBlock);
  }

  const topicPattern = /^chủ\s*đề\s*[:：\-]\s*(.+)$/i;
  const answerPattern = /^đáp\s*án\s*[:：\-]\s*(.+)$/i;

  return blocks.map((lines, index) => {
    let questionParts: string[] = [];
    let topicName = '';
    let rawAnswer = '';
    let section: 'question' | 'topic' | 'answer' = 'question';

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const topicMatch = line.match(topicPattern);
      const answerMatch = line.match(answerPattern);

      if (topicMatch) {
        section = 'topic';
        topicName = topicMatch[1].trim();
        continue;
      }

      if (answerMatch) {
        section = 'answer';
        rawAnswer = answerMatch[1].trim();
        continue;
      }

      if (section === 'question') {
        const cleaned =
          i === 0 ? line.replace(questionStartPattern, '').trim() : line;
        if (cleaned) questionParts.push(cleaned);
      } else if (section === 'answer') {
        rawAnswer = `${rawAnswer} ${line}`.trim();
      } else if (section === 'topic') {
        topicName = `${topicName} ${line}`.trim();
      }
    }

    const text = questionParts.join(' ').replace(/\s{2,}/g, ' ').trim();
    const answers = rawAnswer
      .split('|')
      .map((item) => item.trim())
      .filter(Boolean);

    let issue: string | undefined;
    if (!text) {
      issue = 'Thiếu nội dung câu hỏi';
    } else if (!topicName) {
      issue = 'Thiếu dòng "Chủ đề:"';
    } else if (answers.length === 0) {
      issue = 'Thiếu dòng "Đáp án:"';
    }

    return {
      tempId: `draft-${Date.now()}-${index}`,
      text,
      topicName,
      answers,
      isValid: !issue,
      issue,
    };
  });
}

export const SAMPLE_IMPORT_TEXT = `Câu 1. Ghép từ từ các chữ gợi ý sau: M/A/I/M/A/I
Chủ đề: Ghép chữ
Đáp án: Mỉa mai | Mai mai

Câu 2. Điền từ còn thiếu vào câu tục ngữ sau: Có công mài sắt có ngày nên ....?
Chủ đề: Ca dao tục ngữ
Đáp án: Kim

Câu 3. Sắp xếp các từ sau để có 1 câu tục ngữ hoàn chỉnh? Ăn/Bát/Cháo/Đá
Chủ đề: Ca dao tục ngữ
Đáp án: Ăn cháo đá bát`;
