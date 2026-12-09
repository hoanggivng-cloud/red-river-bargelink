import { EirUploadAdmission } from './eir-upload.admission';
import { EIR_UPLOAD_MAX_CONCURRENT_REQUESTS } from './eir-upload.constants';

describe('EirUploadAdmission', () => {
  it('bounds concurrent uploads and releases capacity safely', () => {
    const admission = new EirUploadAdmission();
    for (let index = 0; index < EIR_UPLOAD_MAX_CONCURRENT_REQUESTS; index += 1)
      expect(admission.tryAcquire()).toBe(true);
    expect(admission.activeCount).toBe(EIR_UPLOAD_MAX_CONCURRENT_REQUESTS);
    expect(admission.tryAcquire()).toBe(false);

    admission.release();
    admission.release();
    admission.release();
    expect(admission.activeCount).toBe(0);
    expect(admission.tryAcquire()).toBe(true);
  });
});
