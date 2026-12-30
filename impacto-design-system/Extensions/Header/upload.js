// The header and the Offline screen can both start a sync, and so can a second
// tap. Two at once would send the same records side by side, and the server
// would save both copies: it only recognises a record that has finished saving.
let running = null;

async function runUpload({
  postOfflineForms,
  cleanupPostedOfflineForms,
  setIsSubmitting,
  setSubmission,
  getQueuedFormCount,
  storeLastSyncTimestamp,
  resetFormCount,
}) {
  if (getQueuedFormCount && (await getQueuedFormCount()) === 0) return;

  const failWith = (reason = false) => {
    setIsSubmitting(false);
    setSubmission(reason);
  };

  setIsSubmitting(true);

  let offlineRecords;
  try {
    offlineRecords = await postOfflineForms();
  } catch (error) {
    failWith(error.code === 209 ? "SessionExpired" : false);
    return;
  }

  const status = offlineRecords?.status;
  if (!["Success", "PartialFailure"].includes(status)) {
    failWith();
    return;
  }

  // On a partial failure some records reached Parse and some did not. Clearing
  // the whole queue destroys the ones that did not — the device is their only
  // copy — and re-sending it whole duplicates the ones that did.
  const { uploadedForms, offlineForms, failures = [] } = offlineRecords;
  const saved = status === "PartialFailure" ? uploadedForms?.saved : uploadedForms;

  let removed = 0;
  try {
    removed = await cleanupPostedOfflineForms(saved, failures, offlineForms);
  } finally {
    // Report what actually left the phone. Anything else would announce forms
    // as submitted while the list below still shows them waiting. None at all
    // is a failure: reported as 0 it matches no message, and Retry looks as if
    // it did nothing.
    setSubmission(removed || false);
    setIsSubmitting(false);
    // Re-measure, even after a full success: a form saved while the upload was
    // running is still waiting, and a zero would tell the surveyor it is not.
    if (resetFormCount) {
      resetFormCount(getQueuedFormCount ? await getQueuedFormCount() : 0);
    }
    if (storeLastSyncTimestamp) await storeLastSyncTimestamp();
  }
}

export async function handleUpload(options) {
  if (running) {
    const { setIsSubmitting, getQueuedFormCount, resetFormCount } = options;
    setIsSubmitting(true);
    await running.catch(() => {});
    setIsSubmitting(false);
    if (resetFormCount && getQueuedFormCount) resetFormCount(await getQueuedFormCount());
    return;
  }
  running = runUpload(options);
  try {
    await running;
  } finally {
    running = null;
  }
}
