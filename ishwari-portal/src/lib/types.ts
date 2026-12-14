export type CourseStatus = 'upcoming' | 'ongoing' | 'completed';
export type EnrollmentStatus = 'In Review' | 'Pending' | 'Active' | 'Withdrawn';

export interface Course {
  id: string;
  name: string;
  description: string;
  category: string;
  fee: number;
  startDate: string; // yyyy-mm-dd
  endDate: string; // yyyy-mm-dd
}

export interface Student {
  id: string;
  uid: string;
  name: string;
  dob: string;
  age: number | null;
  gender: string;
  occupation: string;
  mobile: string;
  email: string;
  address: string;
  education: string;
  priorYoga: 'yes' | 'no';
  priorYogaDetail: string;
  examLanguage: string;
  medical: 'yes' | 'no';
  medicalDetail: string;
  purpose: string;
  /** Comma-separated IDs of the courses the student would like to enroll in. */
  interestedCourses?: string;
  agreedAt: string;
  registeredAt: string;
  /** Firebase Storage path of the profile photo (older students may not have one). */
  photoPath?: string;
  /** Firebase Storage path of the Aadhaar card copy. Never a public URL. */
  aadhaarPath?: string;
}

/** Fields a student may change themselves from the My profile page.
 *  Email, Student ID, Aadhaar and registration dates stay locked. */
export type ProfileChanges = Pick<
  Student,
  | 'name' | 'dob' | 'gender' | 'occupation' | 'mobile' | 'address' | 'education'
  | 'priorYoga' | 'priorYogaDetail' | 'examLanguage' | 'medical' | 'medicalDetail' | 'purpose'
  | 'interestedCourses'
>;

export interface Enrollment {
  id: string;
  studentId: string;
  courseId: string;
  enrolledAt: string;
  fee: number;
  status: EnrollmentStatus;
  statusUpdatedAt: string | null;
  paymentNote: string; // transaction/payment details entered by admin; required before marking Active
}

export interface Payment {
  id: string; // PAY0001...
  enrollmentId: string;
  studentId: string;
  amount: number; // amount the student says they paid in this instalment
  reference: string; // transaction / UTR / cheque reference
  details: string; // free-text payment details written by the student
  /** Private Supabase Storage path for the payment screenshot. */
  proofPath?: string;
  submittedAt: string;
  /** Written by an administrator when something doesn't match; shown to the student. */
  adminComment: string;
  commentUpdatedAt: string | null;
}

export interface Result {
  id: string;
  enrollmentId: string;
  level: string; // 'L1'..'L6' — a course can have several levels, each with its own result
  score: string;
  grade: string;
  pass: boolean;
  certificateId: string;
  publishedAt: string;
}

export interface CertificateFile {
  id: string;
  enrollmentId: string;
  courseId: string;
  certType: string;
  level: string; // 'L1'..'L5' — which level this certificate is for
  fileName: string;
  url: string;
  /** Private Supabase Storage object path; url is a short-lived signed URL. */
  storagePath: string;
  uploadedAt: string;
}

export interface EmailSettings {
  serviceId: string;
  templateId: string;
  publicKey: string;
}

export interface PortalData {
  courses: Course[];
  students: Student[];
  enrollments: Enrollment[];
  results: Result[];
  certificates: CertificateFile[];
  payments: Payment[];
  settings: EmailSettings;
}

export const emptyPortalData: PortalData = {
  courses: [],
  students: [],
  enrollments: [],
  results: [],
  certificates: [],
  payments: [],
  settings: { serviceId: '', templateId: '', publicKey: '' },
};


export type FlashMessage = { type: 'ok' | 'err'; text: string } | null;

