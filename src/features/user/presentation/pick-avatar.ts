import { FilterMode, ImageFormat, MipmapMode, Skia } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import { newId, type LocalFile } from '@/core/files';

/** A profile picture's side in pixels: sharp at the largest avatar on a 3× screen. */
const SIDE = 256;

/**
 * A photo from the library for the profile (#90), cropped square in the system's editor and
 * scaled to 256 px: a JPEG of a few kilobytes that loads at once in a friend's list. Null when
 * cancelled. The library picker needs no photo permission.
 */
export async function pickAvatarPhoto(): Promise<LocalFile | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? scaleToAvatar(asset.uri) : null;
}

/** The centre square of the image at `uri`, scaled to `SIDE`, as a JPEG in the cache. */
async function scaleToAvatar(uri: string): Promise<LocalFile> {
  const image = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(uri));
  if (!image) throw new Error('The picked image could not be read');
  const crop = Math.min(image.width(), image.height());
  const surface = Skia.Surface.Make(SIDE, SIDE);
  if (!surface) throw new Error('No surface to scale the picture on');
  surface.getCanvas().drawImageRectOptions(
    image,
    Skia.XYWHRect((image.width() - crop) / 2, (image.height() - crop) / 2, crop, crop),
    Skia.XYWHRect(0, 0, SIDE, SIDE),
    // Smooth when a photo shrinks tenfold.
    FilterMode.Linear,
    MipmapMode.Linear,
  );
  const bytes = surface.makeImageSnapshot().encodeToBytes(ImageFormat.JPEG, 85);
  const file = new File(Paths.cache, `avatar-${newId()}.jpg`);
  file.create({ overwrite: true });
  file.write(bytes);
  return { uri: file.uri, name: file.name, type: 'image/jpeg', size: bytes.length };
}
