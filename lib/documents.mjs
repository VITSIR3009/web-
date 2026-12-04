import { Document, HeadingLevel, Packer, Paragraph } from 'docx';
import { groupSpeakers, speakerLabel } from './transcripts.mjs';

export const wordContentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function createWordDocument(title, segments) {
  const children = [new Paragraph({ text: title, heading: HeadingLevel.TITLE })];
  for (const { speaker, text } of groupSpeakers(segments)) {
    children.push(
      new Paragraph({ text: speakerLabel(speaker), heading: HeadingLevel.HEADING_2 }),
      new Paragraph({ text }),
    );
  }
  return Packer.toBlob(new Document({ title, sections: [{ children }] }));
}
