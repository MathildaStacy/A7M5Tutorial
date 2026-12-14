import type {LessonProgress} from '../data/db';
import {sectionIds, type Lesson, type SectionId} from './engine';

type Progress = LessonProgress[string];

export function lessonPath(lessons: Lesson[], progress: LessonProgress) {
  let unlocked = true;
  return lessons.map((lesson) => {
    // Global quiz credit stays in storage until its lesson is available.
    const saved: Progress = unlocked ? progress[lesson.id] ?? {} : {};
    const remaining = sectionIds.filter((id) => !saved[id]?.complete);
    const entry = {
      lesson,
      progress: saved,
      unlocked,
      completed: sectionIds.length - remaining.length,
      next: remaining.at(0),
    };
    if (entry.next) unlocked = false;
    return entry;
  });
}

export type LessonEntry = ReturnType<typeof lessonPath>[number];

// A bookmark is a reading position, not proof that a section is still pending.
export function resumeSection(entry: LessonEntry, bookmark: SectionId | null): SectionId {
  if (!entry.unlocked) return 'demo';
  if (
    bookmark &&
    sectionIds.includes(bookmark) &&
    (!entry.next || !entry.progress[bookmark]?.complete)
  )
    return bookmark;
  return entry.next ?? 'demo';
}

export function afterSection(entry: LessonEntry, section: SectionId): SectionId {
  // Replays and previews follow the full lesson. In a live lesson, skip credited work.
  if (!entry.unlocked || !entry.next) return sectionIds[sectionIds.indexOf(section) + 1] ?? 'task';
  return sectionIds.find((id) => id !== section && !entry.progress[id]?.complete) ?? 'task';
}

export function startIndex(progress: Progress, section: 'demo' | 'practice', length: number) {
  const saved = progress[section];
  if (
    length <= 0 ||
    !saved ||
    saved.complete ||
    !Number.isInteger(saved.cursor) ||
    saved.cursor < 0
  )
    return 0;
  return Math.min(saved.cursor, length - 1);
}
