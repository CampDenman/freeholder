// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0

import demoServices from "./demo";
import {
  addGalleryItem,
  createGallery,
  expireGallerySessions,
  galleryBySlug,
  getGallery,
  listGalleries,
  myGalleries,
  removeGalleryItem,
  updateGallery,
  updateGalleryItem,
} from "./service/manage";
import {
  inviteGalleryGuest,
  inviteGalleryPartner,
  listGalleryAccess,
  listGalleryGuests,
  revokeGalleryGuest,
  revokeGalleryPartner,
} from "./service/invites";
import {
  downloadGalleryItem,
  openGalleryWithLogin,
  redeemGalleryGuest,
  unlockGallery,
  viewGalleryItem,
  viewGallerySession,
} from "./service/sessions";
import {
  approveGalleryRound,
  clearGallerySelection,
  listGalleryRounds,
  listGallerySelections,
  reopenGalleryRound,
  setGallerySelection,
  submitGalleryRound,
} from "./service/proofing";
import {
  buildArchiveApply,
  buildArchiveFail,
  buildArchiveSource,
  buildGalleryArchive,
  claimArchiveObject,
  downloadGalleryArchive,
  galleryArchiveState,
  requestGalleryArchive,
} from "./service/archives";
import {
  addGalleryItemToCart,
  addGalleryPriceSheetItem,
  listGalleryPriceSheet,
  removeGalleryPriceSheetItem,
} from "./service/commerce";
import "./service/registrations";

export {
  createGallery,
  updateGallery,
  listGalleries,
  myGalleries,
  getGallery,
  addGalleryItem,
  updateGalleryItem,
  removeGalleryItem,
  galleryBySlug,
  expireGallerySessions,
} from "./service/manage";
export {
  inviteGalleryGuest,
  revokeGalleryGuest,
  inviteGalleryPartner,
  revokeGalleryPartner,
  listGalleryGuests,
  listGalleryAccess,
} from "./service/invites";
export {
  unlockGallery,
  redeemGalleryGuest,
  openGalleryWithLogin,
  viewGallerySession,
  downloadGalleryItem,
  viewGalleryItem,
} from "./service/sessions";
export {
  setGallerySelection,
  clearGallerySelection,
  listGallerySelections,
  submitGalleryRound,
  approveGalleryRound,
  reopenGalleryRound,
  listGalleryRounds,
} from "./service/proofing";
export {
  requestGalleryArchive,
  buildGalleryArchive,
  galleryArchiveState,
  downloadGalleryArchive,
} from "./service/archives";
export {
  addGalleryPriceSheetItem,
  removeGalleryPriceSheetItem,
  listGalleryPriceSheet,
  addGalleryItemToCart,
} from "./service/commerce";

export default [
  ...demoServices,
  createGallery,
  updateGallery,
  listGalleries,
  getGallery,
  addGalleryItem,
  updateGalleryItem,
  removeGalleryItem,
  inviteGalleryGuest,
  inviteGalleryPartner,
  revokeGalleryGuest,
  revokeGalleryPartner,
  listGalleryGuests,
  listGalleryAccess,
  unlockGallery,
  redeemGalleryGuest,
  openGalleryWithLogin,
  myGalleries,
  viewGallerySession,
  viewGalleryItem,
  setGallerySelection,
  clearGallerySelection,
  listGallerySelections,
  submitGalleryRound,
  approveGalleryRound,
  reopenGalleryRound,
  listGalleryRounds,
  requestGalleryArchive,
  buildGalleryArchive,
  buildArchiveSource,
  claimArchiveObject,
  buildArchiveFail,
  buildArchiveApply,
  galleryArchiveState,
  downloadGalleryArchive,
  addGalleryPriceSheetItem,
  removeGalleryPriceSheetItem,
  listGalleryPriceSheet,
  addGalleryItemToCart,
  downloadGalleryItem,
  galleryBySlug,
  expireGallerySessions,
];
