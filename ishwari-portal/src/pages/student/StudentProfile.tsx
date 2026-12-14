import { useEffect, useState } from 'react';
import { SectionLabel } from '../../components/Common';
import { usePortal } from '../../lib/PortalContext';
import { calcAge, courseStatus, fmtDate, fmtMoney } from '../../lib/utils';
import { getStudentFileUrl } from '../../lib/uploads';
import Avatar from '../../components/Avatar';
import type { ProfileChanges } from '../../types';

export default function StudentProfile() {
  const { data, currentStudent, updateMyProfile, updateMyPhoto, updateMyAadhaar, flash } = usePortal();
  const s = currentStudent;

  const [name, setName] = useState(s?.name ?? '');
  const [dob, setDob] = useState(s?.dob ?? '');
  const [gender, setGender] = useState(s?.gender ?? '');
  const [occupation, setOccupation] = useState(s?.occupation ?? '');
  const [mobile, setMobile] = useState(s?.mobile ?? '');
  const [address, setAddress] = useState(s?.address ?? '');
  const [education, setEducation] = useState(s?.education ?? '');
  const [priorYoga, setPriorYoga] = useState<'yes' | 'no'>(s?.priorYoga ?? 'no');
  const [priorYogaDetail, setPriorYogaDetail] = useState(s?.priorYogaDetail ?? '');
  const [examLanguage, setExamLanguage] = useState(s?.examLanguage ?? '');
  const [medical, setMedical] = useState<'yes' | 'no'>(s?.medical ?? 'no');
  const [medicalDetail, setMedicalDetail] = useState(s?.medicalDetail ?? '');
  const [purpose, setPurpose] = useState(s?.purpose ?? '');
  const [interested, setInterested] = useState<string[]>(
    (s?.interestedCourses ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [uploading, setUploading] = useState<'photo' | 'aadhaar' | null>(null);
  const [aadhaarUrl, setAadhaarUrl] = useState<string | null>(null);

  // Show the student's current Aadhaar copy (signed link, visible only to them and admins).
  const aadhaarPath = s?.aadhaarPath;
  useEffect(() => {
    let cancelled = false;
    setAadhaarUrl(null);
    if (!aadhaarPath) return;
    getStudentFileUrl(aadhaarPath)
      .then((u) => { if (!cancelled) setAadhaarUrl(u); })
      .catch((e) => console.error('Could not load Aadhaar copy', e));
    return () => { cancelled = true; };
  }, [aadhaarPath]);

  if (!s) return null;

  /** Everything still empty that the registration form requires. */
  function getMissing(): { key: string; label: string }[] {
    const m: { key: string; label: string }[] = [];
    const add = (bad: boolean, key: string, label: string) => { if (bad) m.push({ key, label }); };
    add(!name.trim(), 'name', 'Full Name');
    add(!dob, 'dob', 'Date of Birth');
    add(!gender, 'gender', 'Gender');
    add(!occupation.trim(), 'occupation', 'Occupation');
    add(!mobile.trim(), 'mobile', 'Mobile Number');
    add(!address.trim(), 'address', 'Address');
    add(!s!.photoPath, 'photo', 'Profile picture');
    add(!s!.aadhaarPath, 'aadhaar', 'Aadhaar card copy');
    add(!education.trim(), 'education', 'Education');
    add(priorYoga === 'yes' && !priorYogaDetail.trim(), 'priorYogaDetail', 'Prior yoga details');
    add(!examLanguage, 'examLanguage', 'Examination language');
    add(medical === 'yes' && !medicalDetail.trim(), 'medicalDetail', 'Medical details');
    add(!purpose.trim(), 'purpose', 'Statement of Purpose');
    return m;
  }
  const missing = getMissing();
  const cls = (k: string) => 'field' + (attempted && missing.some((x) => x.key === k) ? ' invalid' : '');

  async function onFile(kind: 'photo' | 'aadhaar', e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setUploading(kind);
    const outcome = kind === 'photo' ? await updateMyPhoto(file) : await updateMyAadhaar(file);
    setUploading(null);
    if (outcome.ok) flash('ok', kind === 'photo' ? 'Your profile picture has been updated.' : 'Your Aadhaar card copy has been updated.');
    else setError(outcome.error || 'Could not upload the file.');
  }

  const toggleCourse = (id: string) =>
    setInterested((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  // Courses still open to enroll in, plus any the student already picked earlier.
  const selectable = data.courses.filter((c) => courseStatus(c) !== 'completed' || interested.includes(c.id));

  async function save() {
    setError(null);
    setAttempted(true);
    if (missing.length > 0) {
      setError('Please fill in the highlighted fields before saving: ' + missing.map((x) => x.label).join(', ') + '.');
      document.getElementById('f-' + missing[0].key)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const changes: ProfileChanges = {
      name: name.trim(), dob, gender, occupation: occupation.trim(), mobile: mobile.trim(),
      address: address.trim(), education: education.trim(),
      priorYoga, priorYogaDetail: priorYoga === 'yes' ? priorYogaDetail.trim() : '',
      examLanguage,
      medical, medicalDetail: medical === 'yes' ? medicalDetail.trim() : '',
      purpose: purpose.trim(),
      interestedCourses: interested.join(','),
    };
    setSaving(true);
    const outcome = await updateMyProfile(changes);
    setSaving(false);
    if (!outcome.ok) { setError(outcome.error || 'Could not save your profile.'); return; }
    flash('ok', 'Your profile has been saved.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const age = calcAge(dob);

  return (
    <>
      <SectionLabel>MY PROFILE</SectionLabel>
      <div className="panel" style={{ maxWidth: 640 }}>
        <div className="sub">
          Update your details and press Save profile. Your email and Student ID can't be changed here — contact the institute if they need correcting. You can also replace your profile picture and Aadhaar card copy below (those upload straight away).
        </div>
        {error && <div className="msg err">{error}</div>}

        <fieldset>
          <legend>Account</legend>
          <div className="row2">
            <div className="field">
              <label>Student ID</label>
              <input readOnly style={{ background: '#F7F5EE' }} value={s.id} />
            </div>
            <div className="field">
              <label>Email (your login)</label>
              <input readOnly style={{ background: '#F7F5EE' }} value={s.email} />
            </div>
          </div>
          <div className="upload-hint">Registered on {fmtDate((s.registeredAt || '').slice(0, 10))}</div>
        </fieldset>

        <fieldset>
          <legend>Photo &amp; Identity Proof</legend>
          <div id="f-photo" className={cls('photo')}>
            <label>Profile picture (passport-size, clear face)</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <Avatar name={s.name} photoPath={s.photoPath} size={72} />
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploading !== null}
                onChange={(e) => onFile('photo', e)}
              />
            </div>
            <div className="upload-hint">
              {uploading === 'photo' ? 'Uploading…' : 'JPG, PNG or WebP. Choosing a file replaces your current picture immediately.'}
            </div>
          </div>
          <div id="f-aadhaar" className={cls('aadhaar')}>
            <label>Aadhaar card (copy)</label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploading !== null}
              onChange={(e) => onFile('aadhaar', e)}
            />
            <div className="upload-hint">
              {uploading === 'aadhaar'
                ? 'Uploading…'
                : s.aadhaarPath
                  ? 'A copy is on file. Choosing a new file replaces it immediately. Visible only to you and the Institute administrators.'
                  : 'No copy on file yet. Upload a clear photo or scan (JPG, PNG or WebP).'}
            </div>
            {aadhaarUrl && (
              <img src={aadhaarUrl} alt="Your Aadhaar card" style={{ display: 'block', marginTop: 8, maxWidth: 260, border: '1px solid var(--line)', borderRadius: 6 }} />
            )}
          </div>
        </fieldset>

        <fieldset>
          <legend>Personal Information</legend>
          <div id="f-name" className={cls('name')}>
            <label>Full Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="row3">
            <div id="f-dob" className={cls('dob')}>
              <label>Date of Birth</label>
              <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
            </div>
            <div className="field">
              <label>Age</label>
              <input readOnly style={{ background: '#F7F5EE' }} value={age === null ? '' : age} />
            </div>
            <div id="f-gender" className={cls('gender')}>
              <label>Gender</label>
              <div className="radio-row">
                {['Male', 'Female', 'Other'].map((g) => (
                  <label key={g}>
                    <input type="radio" name="pGender" checked={gender === g} onChange={() => setGender(g)} /> {g}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <div id="f-occupation" className={cls('occupation')}>
            <label>Occupation</label>
            <input value={occupation} onChange={(e) => setOccupation(e.target.value)} />
          </div>
        </fieldset>

        <fieldset>
          <legend>Contact Details</legend>
          <div id="f-mobile" className={cls('mobile')}>
            <label>Mobile Number</label>
            <input value={mobile} onChange={(e) => setMobile(e.target.value)} />
          </div>
          <div id="f-address" className={cls('address')}>
            <label>Address</label>
            <textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
        </fieldset>

        <fieldset>
          <legend>Education &amp; Yoga Background</legend>
          <div id="f-education" className={cls('education')}>
            <label>Highest qualification / education background</label>
            <input value={education} onChange={(e) => setEducation(e.target.value)} />
          </div>
          <div className="field">
            <label>Do you have any previous knowledge or certification in Yoga?</label>
            <div className="radio-row">
              <label><input type="radio" name="pYogaPrior" checked={priorYoga === 'no'} onChange={() => setPriorYoga('no')} /> No</label>
              <label><input type="radio" name="pYogaPrior" checked={priorYoga === 'yes'} onChange={() => setPriorYoga('yes')} /> Yes (please specify)</label>
            </div>
          </div>
          {priorYoga === 'yes' && (
            <div id="f-priorYogaDetail" className={cls('priorYogaDetail')}>
              <label>Please specify</label>
              <input value={priorYogaDetail} onChange={(e) => setPriorYogaDetail(e.target.value)} />
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend>Examination Details</legend>
          <div id="f-examLanguage" className={cls('examLanguage')}>
            <label>Preferred Language for Examination</label>
            <div className="radio-row">
              {['English', 'Hindi', 'Marathi'].map((lang) => (
                <label key={lang}>
                  <input type="radio" name="pExamLang" checked={examLanguage === lang} onChange={() => setExamLanguage(lang)} /> {lang}
                </label>
              ))}
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend>Medical Information</legend>
          <div className="field">
            <label>Do you have any medical history or health condition that we should be aware of?</label>
            <div className="radio-row">
              <label><input type="radio" name="pMedical" checked={medical === 'no'} onChange={() => setMedical('no')} /> No</label>
              <label><input type="radio" name="pMedical" checked={medical === 'yes'} onChange={() => setMedical('yes')} /> Yes (please specify)</label>
            </div>
          </div>
          {medical === 'yes' && (
            <div id="f-medicalDetail" className={cls('medicalDetail')}>
              <label>Please specify</label>
              <input value={medicalDetail} onChange={(e) => setMedicalDetail(e.target.value)} />
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend>Courses I'd like to enroll in</legend>
          <div className="sub">Tick the courses you are interested in. This only records your interest — to actually enroll, use Enroll in a course.</div>
          {selectable.length === 0 ? (
            <div className="upload-hint">No courses are open right now — check back soon.</div>
          ) : (
            selectable.map((c) => (
              <div className="agree-row" key={c.id}>
                <input type="checkbox" id={`int-${c.id}`} checked={interested.includes(c.id)} onChange={() => toggleCourse(c.id)} />
                <label htmlFor={`int-${c.id}`}>
                  {c.name} — {fmtMoney(c.fee)}{c.startDate ? ` — ${courseStatus(c) === 'ongoing' ? 'started' : 'starts'} ${fmtDate(c.startDate)}` : ''}
                </label>
              </div>
            ))
          )}
        </fieldset>

        <fieldset>
          <legend>Statement of Purpose</legend>
          <div id="f-purpose" className={cls('purpose')}>
            <label>Why do you wish to enroll in these courses?</label>
            <textarea rows={3} value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          </div>
        </fieldset>

        <button className="btn gold" style={{ width: '100%' }} onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save profile'}
        </button>
      </div>
    </>
  );
}
