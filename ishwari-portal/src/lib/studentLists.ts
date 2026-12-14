import type { Course, Enrollment, EnrollmentStatus, PortalData, Student } from '../types';
import { buildCSV } from './csv';

export type StatusFilter = EnrollmentStatus | 'all';

export interface StudentListRow {
  enrollment: Enrollment;
  student: Student | undefined;
}

/** Enrollments (with their student) for one course, optionally limited to one status. */
export function studentsForCourse(data: PortalData, courseId: string, status: StatusFilter): StudentListRow[] {
  return data.enrollments
    .filter((e) => e.courseId === courseId && (status === 'all' || e.status === status))
    .sort((a, b) => a.enrolledAt.localeCompare(b.enrolledAt))
    .map((enrollment) => ({ enrollment, student: data.students.find((s) => s.id === enrollment.studentId) }));
}

export function listTitle(course: Course, status: StatusFilter): string {
  return status === 'all' ? `${course.name} — all applicants` : `${course.name} — ${status}`;
}

/** CSV text for a student list, ready for downloadCSV(). */
export function studentListCSV(rows: StudentListRow[]): string {
  const header = ['#', 'Student ID', 'Name', 'Mobile', 'Email', 'Registration ID', 'Status', 'Enrolled on', 'Payment / transaction details'];
  const body = rows.map((r, i) => [
    i + 1,
    r.student?.id ?? '',
    r.student?.name ?? '',
    r.student?.mobile ?? '',
    r.student?.email ?? '',
    r.enrollment.id,
    r.enrollment.status,
    r.enrollment.enrolledAt.slice(0, 10),
    r.enrollment.paymentNote || '',
  ]);
  return buildCSV([header, ...body]);
}

export function safeFileName(s: string): string {
  return s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'list';
}
