// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0

import captureServices from "./capture";
import {
  assetUsage,
  restoreAsset,
  retireOwnedAssetsForErasure,
  setFocalPoint,
  trashAsset,
  updateAssetDetails,
} from "./service/metadata-trash";
import { applyStoredOriginal, claimProxyUpload, uploadAsset } from "./service/upload-proxy";
import {
  beginUpload,
  beginUploadApply,
  declareUploadParts,
  signUploadClaim,
  signUploadParts,
  uploadStatus,
  uploadStatusSource,
} from "./service/upload-session";
import { reserveProxyObject } from "./service/shared";
import {
  abortUpload,
  abortUploadApply,
  abortUploadClaim,
  applyCaptureComplete,
  completeUpload,
  completeUploadSource,
  failDirectUpload,
  registerStoredOriginal,
} from "./service/upload-complete";
import {
  applyWatermarkBackfill,
  authorizeAssetDownload,
  authorizeObjectDelivery,
  backfillWatermarks,
  getAsset,
  listAssets,
  listWatermarkBackfill,
  privateAssetDownloadAccess,
  resolveAsset,
  resolveImage,
} from "./service/delivery";
import {
  acceptAltTextSuggestion,
  altTextSuggestionSourceService,
  altTextSuggestionState,
  applyAltTextSuggestion,
  dismissAltTextSuggestion,
  generateAltTextSuggestion,
  listAltTextSuggestionStates,
  setAltText,
} from "./service/alt-text";
import {
  applyRescan,
  purgeApply,
  purgeAsset,
  purgeClaim,
  purgeExpiredAsset,
  purgeExpiredClaim,
  rescanAsset,
  rescanSourceService,
} from "./service/purge-rescan";

export { MULTIPART_PART_BYTES } from "./service/shared";
export { uploadAsset } from "./service/upload-proxy";
export {
  beginUpload,
  uploadStatus,
  declareUploadParts,
  signUploadParts,
} from "./service/upload-session";
export { completeUpload, registerStoredOriginal, abortUpload } from "./service/upload-complete";
export {
  listAssets,
  getAsset,
  type ResolvedSource,
  type ResolvedImage,
  resolveImage,
  renderableImage,
  type ResolvedAsset,
  resolveAsset,
  authorizeAssetDownload,
  authorizeObjectDelivery,
  backfillWatermarks,
} from "./service/delivery";
export {
  setAltText,
  altTextSuggestionState,
  listAltTextSuggestionStates,
  generateAltTextSuggestion,
  acceptAltTextSuggestion,
  dismissAltTextSuggestion,
} from "./service/alt-text";
export {
  setFocalPoint,
  updateAssetDetails,
  assetUsage,
  trashAsset,
  deleteAsset,
  restoreAsset,
  retireOwnedAssetsForErasure,
} from "./service/metadata-trash";
export {
  purgeAsset,
  purgeExpiredAsset,
  rescanAsset,
  purgeExpiredMedia,
  cleanupOrphanedMedia,
} from "./service/purge-rescan";

export default [
  retireOwnedAssetsForErasure,
  uploadAsset,
  claimProxyUpload,
  applyStoredOriginal,
  beginUpload,
  beginUploadApply,
  reserveProxyObject,
  uploadStatus,
  uploadStatusSource,
  declareUploadParts,
  signUploadParts,
  signUploadClaim,
  completeUpload,
  completeUploadSource,
  failDirectUpload,
  applyCaptureComplete,
  registerStoredOriginal,
  abortUpload,
  abortUploadClaim,
  abortUploadApply,
  listAssets,
  getAsset,
  resolveImage,
  resolveAsset,
  privateAssetDownloadAccess,
  authorizeAssetDownload,
  authorizeObjectDelivery,
  backfillWatermarks,
  listWatermarkBackfill,
  applyWatermarkBackfill,
  assetUsage,
  altTextSuggestionState,
  listAltTextSuggestionStates,
  generateAltTextSuggestion,
  altTextSuggestionSourceService,
  applyAltTextSuggestion,
  acceptAltTextSuggestion,
  dismissAltTextSuggestion,
  setAltText,
  setFocalPoint,
  updateAssetDetails,
  trashAsset,
  restoreAsset,
  purgeAsset,
  purgeClaim,
  purgeExpiredAsset,
  purgeExpiredClaim,
  purgeApply,
  rescanAsset,
  rescanSourceService,
  applyRescan,
  ...captureServices,
];
