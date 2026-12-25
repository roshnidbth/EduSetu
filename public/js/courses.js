// Joins the parts of a lesson that are the same in every language (order, length and
// right answers, in content/courses.json) with its text (in content/<language>/).
export function joinCourses(structure, texts) {
  return structure.courses.map((course, index) => {
    const text = texts[index];
    return {
      ...course,
      ...text,
      lessons: course.lessons.map((lesson) => {
        const lessonText = text.lessons[lesson.id];
        return {
          ...lesson,
          ...lessonText,
          key: `${course.id}/${lesson.id}`,
          course: course.id,
          figure: { ...lesson.figure, text: lessonText.figure },
          quiz: lessonText.quiz.map((question, number) => ({ ...question, right: lesson.answers[number] })),
        };
      }),
    };
  });
}
