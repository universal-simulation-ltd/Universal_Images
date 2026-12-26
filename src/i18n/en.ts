// English (en-GB): the source, and the shape every other language follows.
// A key is `<namespace>.<key>` everywhere else. Placeholders are `{name}`; a
// plural is two keys sharing a stem (`images_one`, `images_other`).
//
// The phone chrome's own rows (the ⋯ sheet, the grid's swipes, Undo) and the
// Actions menu's rows are in src/native/strings.ts and appStrings.ts, and the
// guides in src/knowledge. scripts/i18n.test.mjs checks the first two as well.

const common = {
  close: 'Close',
  done: 'Done',
  reset: 'Reset',
  undo: 'Undo',
  dismiss: 'Dismiss',
  none: 'None',
  width: 'Width',
  height: 'Height',
  size: 'Size',
  format: 'Format',
  crop: 'Crop',
  metadata: 'Metadata',
  collage: 'Collage',
  can_identify: 'Can identify you',
  custom_colour: 'Custom colour',
  percent: '{n}%',
  bytes_b: '{n} B', // file sizes
  bytes_kb: '{n} KB',
  bytes_mb: '{n} MB',
  images_one: '{count} image',
  images_other: '{count} images',
  // Colours: the swatches of Fill background, Box colour and the collage's Background.
  black: 'Black',
  white: 'White',
  grey: 'Grey',
  orange: 'Orange',
  transparent: 'Transparent',
}

const turn = {
  title: 'Rotate and flip',
  left: 'Rotate left',
  right: 'Rotate right',
  flip_h: 'Flip left to right',
  flip_v: 'Flip top to bottom',
  failed: 'Could not turn that picture: {message}',
}

const limit = {
  title: 'File size limit',
  off: 'No limit',
  other: 'Other, in KB',
  shrunk: 'Saved at {width} × {height} to fit.',
  over: 'Can\'t get under {size}. This is as small as it goes.',
}

const app = {
  meta_title: 'Universal Images: resize and optimise, in your browser', // the tab's title
  meta_description: 'Universal Images: drag, resize and optimise images entirely in your browser. Free, open source, no uploads, no tracking.',
  personal_title: '{name}’s Images', // the bar's name for the app once signed in; {name} is the person's first name
  personal_title_mine: 'My Images', // signed in, no name known
  decoding: 'Decoding images…',
  dock: 'Images', // screen reader: the bar at the foot of the page on a phone
  all_images: 'All images',
  all_images_count: 'All images ({n})',
  footer: 'With {heart} from {link}',
  footer_love: 'love', // read out in place of the heart
  github_aria: 'Universal Images on GitHub',
  github_title: 'View source on GitHub',
  drop_title: 'Drop to add',
  file_menu: 'File', // the first section of the Actions menu
}

const shortcuts = {
  removing: 'Removing…',
  restore_bg: 'Restore bg', // bg = background; short, it sits in the top bar
  remove_bg: 'Remove bg',
  restore_bg_tip: 'Put the original background back',
  remove_bg_tip: 'Remove the background (runs on your device)',
  detecting: 'Detecting…',
  faces_count: 'Faces · {n}',
  blur_faces: 'Blur faces',
  faces_on_tip: 'Faces blurred, open the panel to choose which',
  faces_off_tip: 'Find faces and blur them (runs on your device)',
  boxes_count: 'Boxes · {n}',
  redact: 'Redact',
  redact_on_tip: 'Stop drawing boxes',
  redact_off_tip: 'Cover part of the picture with solid boxes',
  with_tip: '{label}: {tip}', // the hover text: the button's name, then what it does
}

const landing = {
  headline: 'That {em}.', // the second line; the first is "Universal Images,"
  headline_em: 'just work',
  lead: 'Resize, crop, convert and shrink photos right here on your device. Drop one or many.',
  lead_phone: 'Resize, crop, convert and shrink photos right here on your phone. Choose one or many.',
  choose_photos: 'Choose photos',
  drop_label: 'Drop images here, or click to browse',
  drop_here: 'Drop images here',
  drop_open: 'Drop to open',
  click_to_browse: 'or click to browse',
  drop_hint: '{types}, anywhere on this page will do',
  try_example: 'Try with example image',
  loading_example: 'Loading example…',
  example_status: 'Failed to load example image ({status})',
  example_failed: 'Couldn\'t load the example image: {message}',
  or: 'or',
  convert: 'Convert & compress',
  convert_tail: ': change format or quality', // follows landing.convert on a wide screen
  free_edit: 'Edit images for free',
  free_resize: 'Resize images for free',
  free_convert: 'Convert images for free',
  free_background: 'Remove background (AI) for free',
  free_faces: 'Redact (AI) image faces for free',
  free_metadata: 'Strips image metadata for free',
  no_uploads: 'No forced uploads',
  no_scraping: 'No data scraping',
  no_ads: 'No advertising',
}

const grid = {
  remove_named: 'Remove {name}',
  collage_tip: 'Put these photos together in one image',
}

const panel = {
  open_image: 'Open an image',
  select_image: 'Select an image to resize.',
  file_name: 'File name',
  rename_tip: 'Rename: this becomes the name of the file you download',
  metadata_tip: 'See what this photo reveals about you',
  metadata_warn: '· can identify you', // follows "Metadata" on the badge
  custom_size: 'Custom size (px)',
  unlink_tip: 'Unlink aspect ratio',
  link_tip: 'Link aspect ratio',
  linked: 'Linked', // width and height change together
  unlinked: 'Unlinked',
  aspect: 'Source aspect {ratio} · scaling to {pct}',
  actual_tip: 'Showing at actual pixel size',
  scaled_tip: 'Scaled to fit the preview area',
}

const crop = {
  remove: 'Remove crop',
  esc: 'Esc', // the Escape key
  manual: 'Manual crop',
  or_drag: 'or drag',
  auto: 'Autocrop',
  auto_replace: 'Find the subject in the whole image and crop to it, replacing your crop.',
  auto_trim: 'Trim the blank border around your image.',
  auto_max: 'Max',
  auto_max_hint: 'Tightest',
  auto_square_hint: 'Square',
  auto_ratio: 'Keep ratio',
  auto_ratio_hint: 'Same shape',
  auto_scanning: 'Scanning for whitespace…',
  auto_nothing: 'Nothing to trim: no blank border found.',
  auto_failed: 'Autocrop could not read this image.',
  hint: 'Drag on the image to draw a crop, then drag inside to move it or pull a handle to resize. Autocrop trims the blank border automatically.',
  adjust_tip: 'Drag to adjust the crop',
  apply: 'Apply crop',
  apply_tip: 'Apply crop (Enter)',
  remove_tip: 'Remove crop (Esc)',
  discard: 'Discard this crop',
  discard_tip: 'Discard this crop (Esc)',
  edit: 'Edit crop',
  edit_tip: 'Edit the crop against the whole photo',
  handles_hint: 'Drag a handle to adjust · drag inside to crop again · hold Shift to keep the ratio',
  draw_hint: 'Drag to crop · hold Shift to keep the ratio',
  reframe: 'Drag to reframe · {w} × {h} px',
}

const background = {
  title: 'Background',
  removed: 'Removed',
  restore: 'Restore background',
  remove: 'Remove background',
  removing: 'Removing background…',
  ai: 'AI', // artificial intelligence: a small tag on the button
  downloading: 'Downloading model: {pct}',
  working: 'Working on your device…',
  first_use: 'First use downloads a one-time model (~40 MB), then it\'s cached.',
  ready: 'Cut-out ready: export as PNG to keep the transparency.',
  hint: 'One-click cut-out. Runs entirely on your device: your image is never uploaded.',
  failed: 'Background removal failed. Please try again.',
  fill: 'Fill background',
  fill_needs: 'Requires a transparent background: remove the background first',
  custom: 'Custom background colour',
  fill_hint: 'Replace the transparent background with a colour.',
  fill_hint_locked: 'Remove the background first to replace it with a colour.',
}

const redact = {
  title: 'Redact areas',
  draw: 'Draw boxes on the picture',
  drawing: 'Done drawing boxes',
  box_word_one: 'box', // beside its number, in a chip: "3 | boxes"
  box_word_other: 'boxes',
  colour: 'Box colour',
  colour_selected: ': changes the selected box too', // follows redact.colour while a box is selected
  colour_boxes: '{colour} boxes', // screen reader: a colour swatch
  custom: 'Custom box colour',
  remove_all_one: 'Remove all {count} box',
  remove_all_other: 'Remove all {count} boxes',
  hint: 'Cover names, number plates or anything else with a solid box. Boxes stay movable while you edit; the picture you download has them painted in for good.',
  remove_box: 'Remove this box',
  remove_box_tip: 'Remove this box (Delete)',
  stop_tip: 'Stop drawing boxes (Esc)',
  canvas_hint: 'Drag to cover something · tap to drop a box · drag a box to move it',
}

const faces = {
  title: 'Redact faces',
  blurred: 'blurred', // beside a number, in a chip: "3 | blurred"
  detecting: 'Detecting faces…',
  detect: 'Detect & blur faces',
  none: 'No faces detected in this image.',
  scanning: 'Scanning…',
  scan_again: 'Scan again',
  remove_blur: 'Remove blur',
  blur_one: 'Blur {count} face',
  blur_other: 'Blur {count} faces',
  style_blur: 'Blur',
  style_pixelate: 'Pixelate',
  strength: 'Strength',
  strength_aria: 'Face blur strength',
  list: 'Faces',
  list_hint: ': tap to keep one visible', // follows faces.list
  on_tip: 'Blurred: tap to keep visible',
  off_tip: 'Visible: tap to blur',
  face_n: 'Face {n}',
  failed: 'Face detection failed. Please try again.',
  first_use: 'First use downloads a one-time face model (~2 MB), then it’s cached.',
  hint: 'Detects and blurs faces entirely on your device: your image is never uploaded.',
}

const social = {
  title: 'Social Media Sizes',
  active: 'Active',
  clear: 'Clear social crop · go back to free sizing',
  hint: 'Picking a size shows a crop frame on the preview: drag it to reframe so your image isn\'t squished.',
  square_post: 'Square post',
  portrait_post: 'Portrait post',
  story: 'Story / Reel',
  post_image: 'Post image',
  header: 'Header',
  profile_banner: 'Profile banner',
  thumbnail: 'Thumbnail',
  channel_banner: 'Channel banner',
  cover_photo: 'Cover photo',
}

const output = {
  title: 'Export',
  convert: 'Convert', // a tag on the card when you came in through "Convert & compress"
  estimated: 'Estimated output',
  download: 'Download {format}',
  exporting: 'Exporting…',
  more: 'More export options',
  more_tip: 'Format, quality and backup',
  options: 'Export options',
  avif_note: 'AVIF gives the smallest files, but isn\'t supported everywhere for viewing yet.',
  transparency: 'Allow transparency',
  transparency_hint: 'Off fills the background white behind the image.',
  quality: 'Quality',
  quality_hint: 'The preview reflects the chosen quality.',
  zipping: 'Zipping {n}…',
  download_all: 'Download all as .zip ({n})',
  back_up: 'Back up to edit later',
  stripped: 'EXIF and location metadata are stripped on export.',
  last: 'Last download',
  saved: 'Saved {size} · {bytes} ({change})',
  smaller: '{pct} smaller',
  bigger: '{pct} bigger',
  same: 'about the same size',
  failed: 'Export failed: {message}',
  batch_failed: 'Batch export failed: {message}',
}

const collage = {
  // Layouts: the picker's hover text, and the line under it.
  row2: 'Side by side',
  col2: 'One above the other',
  row3: 'Three across',
  col3: 'Three stacked',
  bigL3: 'Big left, two right',
  bigT3: 'Big top, two below',
  grid4: 'Two by two',
  bigL4: 'Big left, three right',
  bigT4: 'Big top, three below',
  grid6: 'Three by two',
  grid9: 'Three by three',
  shape_fit: 'Fit photos',
  shape_square: 'Square',
  shape_portrait: 'Portrait {ratio}',
  shape_story: 'Story {ratio}',
  shape_wide: 'Wide {ratio}',
  shape_landscape: 'Landscape {ratio}',
  shape_tall: 'Tall {ratio}',
  canvas_label: '{layout} collage, {filled} of {total} spaces filled',
  hint: 'Tap a space, then a photo below to put it there. Drag inside a space to move the photo.',
  photos: 'Photos · space {n} of {total}',
  previous: 'Previous space',
  next: 'Next space',
  put: 'Put {name} in space {n}',
  add_photos: 'Add more photos',
  zoom: 'Zoom',
  zoom_aria: 'Zoom in space {n}',
  empty: 'Empty', // a button: takes the photo out of the space
  layout: 'Layout',
  shape: 'Shape',
  fit_hint: 'Each photo keeps its whole picture: nothing is cropped.',
  spacing: 'Spacing',
  corners: 'Rounded corners',
  background: 'Background',
  colour: 'Colour',
  size: 'Size (long edge)',
  png_hint: 'A transparent background saves as PNG: JPEG has no transparency.',
  empty_spaces_one: '{count} empty space: it saves as background.',
  empty_spaces_other: '{count} empty spaces: they save as background.',
  add_tip: 'Add the collage to your images, to resize or convert it like any other',
  adding: 'Adding…',
  add: 'Add to images',
  saving: 'Saving…',
  download: 'Download',
  unreadable: 'Could not read {name}',
  too_big: 'This device could not make an image that size: try a smaller one',
}

const metadata = {
  what: 'What is metadata?',
  what_body: 'Your camera writes a hidden note into every photo: where you were, the moment you pressed the shutter, and which phone or camera took it. It stays in the file when you send or post it. Stripping it removes the note and leaves the picture exactly as it is.',
  failed: 'Could not strip the metadata',
  removed_one: 'Metadata removed: {count} byte dropped.',
  removed_other: 'Metadata removed: {count} bytes dropped.',
  removed_note: 'The picture itself wasn’t re-compressed, so there’s no quality loss.',
  unsupported: 'Metadata can’t be stripped in place from this file type.',
  unsupported_note: 'Every image you export from Universal Images is re-encoded, which drops metadata anyway, so a downloaded copy will be clean.',
  converted: 'This file was converted when you added it, so the copy Universal Images holds has already lost the original’s metadata. What’s below is what the file you dropped in was carrying.',
  nothing: 'No metadata found in this image. Nothing to strip.',
  identifying_one: '{count} of these field could identify you, your location or your device.',
  identifying_other: '{count} of these fields could identify you, your location or your device.',
  accuracy: 'Accurate to within a few metres: usually a home, school or workplace.',
  copy: 'Copy',
  copied: 'Copied',
  thumbnail: 'Embedded thumbnail',
  thumbnail_note: 'A small preview saved alongside the photo. It’s made before edits, so it can still show what was cropped or retouched out.',
  other: 'Other tags',
  other_count_one: '{count} further technical tag',
  other_count_other: '{count} further technical tags',
  other_note: 'Exposure, white balance, maker notes and similar: removed too.',
  scrub: 'Scrub metadata',
  scrubbing: 'Stripping…',
}

// The names of the metadata fields a photo can carry.
const fields = {
  location: 'Location',
  camera: 'Camera',
  date_taken: 'Date taken',
  date_created: 'Date created',
  date_modified: 'Date modified',
  lens: 'Lens',
  camera_serial: 'Camera serial number',
  lens_serial: 'Lens serial number',
  software: 'Software',
  computer: 'Computer',
  artist: 'Artist',
  copyright: 'Copyright',
  owner: 'Owner',
  camera_owner: 'Camera owner',
  creator: 'Creator (XMP)',
  byline: 'By-line (IPTC)',
  credit: 'Credit (IPTC)',
  city: 'City (IPTC)',
  country: 'Country (IPTC)',
  author: 'Author',
  description: 'Description',
  comment: 'Comment',
  orientation: 'Orientation',
}

const map = {
  aria_place: 'Map showing the photo\'s location in {place}',
  aria: 'Map showing the photo\'s location',
  reading: 'Reading the map…',
  at_sea: 'Not inside any country: at sea, or not a real place.',
  offshore: 'About {km} km off the coast of {country}.',
  km_from: '{km} km from {place}',
  too_small: 'Too small to draw at this scale: the dot is the place.',
  credit: 'Place names from GeoNames (CC BY 4.0); boundaries from Natural Earth.',
  note_region: 'Your coordinates never left this tab. The county outlines came from this app’s own server, which reveals the country and nothing finer.',
  note_country: 'Drawn from boundaries stored in the app. Nothing was looked up, so nothing was sent.',
  zoom: 'Zoom in to county and town',
  zooming: 'Zooming in…',
  zoom_note: 'Asks this app’s own server for {country}’s county outlines, which tells it the country, and nothing else. Your coordinates are not sent.',
  zoom_failed: 'Couldn’t fetch the county outlines: you may be offline. The map above is drawn from the app’s own data and is unaffected.',
}

const backup = {
  title: 'Back up this image',
  device: 'On this device',
  free: 'Free',
  device_body: 'Your images are resized entirely in this browser and never uploaded. Use Download to save the result to your device, free.',
  desktop: 'Save to desktop',
  reimport: 'Re-import later',
  desktop_body: 'Download a backup of your original image plus your crop and size settings. Import it any time, on any device, to carry on editing where you left off.',
  desktop_warning: 'It holds your original image as you added it, so it can still carry the photo’s location and camera details, unlike Download. Scrub metadata first if you’ll share it.',
  download: 'Download backup',
  import: 'Import a backup',
  importing: 'Importing…',
  select: 'Select an image to back it up, or import a backup to restore one.',
  restored: '✓ Backup restored: your image is loaded.',
  no_image: 'No image is selected.',
  not_json: 'That file isn\'t a Universal Images backup (it isn\'t valid JSON).',
  not_ours: 'That file isn\'t a Universal Images backup.',
  newer: 'This backup was made by a newer version of Universal Images: update the app to open it.',
  unreadable: 'This backup is damaged: the picture inside it can’t be read.',
  unopenable: 'This backup is damaged: the picture inside it can’t be opened.',
}

// ⚠️ Keep {name} at the very start or the very end of a sentence: the notice
// has the file's name as its heading, and the store cuts it out of the reason
// (reasonWithoutFilename in stores/imageStore.ts).
const errors = {
  open_named: 'Couldn\'t open {name}',
  open_many_one: 'Couldn\'t open {count} file',
  open_many_other: 'Couldn\'t open {count} files',
  reason: '{name}: {reason}',
  not_image: 'Not an image file',
  not_decoded: 'Could not be decoded',
  empty_file: '{name} came through empty, try adding it again',
  unreadable: '{name} could not be read from this device: if it lives in the cloud, open it in your photos app first so it downloads',
  heic: 'This HEIC couldn’t be decoded: {why}',
  svg_parse: 'Could not parse SVG {name}',
  svg_render: 'Could not render SVG {name}',
  svg_raster: 'Could not rasterise SVG {name}',
  decode: 'Could not decode {name}',
  canvas: 'This browser wouldn’t give us a {w} × {h} canvas. Try a smaller size: phones limit how big a picture they will draw.',
  encoding: 'Encoding failed',
  redacted: 'Could not render redacted image',
}

export const en = {
  common, turn, limit, app, shortcuts, landing, grid, panel, crop, background, redact, faces,
  social, output, collage, metadata, fields, map, backup, errors,
}

/** The shape every language must match exactly. */
export type Messages = {
  [N in keyof typeof en]: { [K in keyof (typeof en)[N]]: string }
}
