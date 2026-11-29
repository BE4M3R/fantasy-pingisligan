// Full-screen iPhone dimensions in CSS pixels, followed by the pixel ratio.
const iPhoneScreens = [
  [375, 667, 2],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [414, 896, 2],
  [414, 896, 3],
  [420, 912, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
] as const;

export const appleStartupImages = iPhoneScreens.flatMap(([width, height, pixelRatio]) =>
  (["portrait", "landscape"] as const).map((orientation) => {
    const pixelWidth = (orientation === "portrait" ? width : height) * pixelRatio;
    const pixelHeight = (orientation === "portrait" ? height : width) * pixelRatio;

    return {
      url: `/branding/apple-startup/${pixelWidth}x${pixelHeight}.png`,
      media: `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${pixelRatio}) and (orientation: ${orientation})`,
      pixelWidth,
      pixelHeight,
      pixelRatio,
    };
  }),
);
