import type { CourseRecord } from './types'

export interface CourseStats {
  earnedCredits: number
  selectedCredits: number
  weightedGpa: number
  categoryCredits: Array<{ category: string; credits: number }>
}

export function computeCourseStats(courses: CourseRecord[]): CourseStats {
  let earnedCredits = 0
  let selectedCredits = 0
  let weightedSum = 0
  const categories = new Map<string, number>()

  for (const course of courses) {
    if (course.credit === null) continue
    earnedCredits += course.credit
    categories.set(course.category, (categories.get(course.category) ?? 0) + course.credit)

    if (course.included && course.gpa !== null) {
      selectedCredits += course.credit
      weightedSum += course.gpa * course.credit
    }
  }

  return {
    earnedCredits,
    selectedCredits,
    weightedGpa: selectedCredits > 0 ? weightedSum / selectedCredits : 0,
    categoryCredits: [...categories.entries()]
      .map(([category, credits]) => ({ category, credits }))
      .sort((a, b) => b.credits - a.credits || a.category.localeCompare(b.category, 'zh-CN')),
  }
}
