// The extensions upscayl-bin picks up in folder mode (is_image_file).
const BATCH_INPUT_EXTENSIONS = [".jpg", ".jpeg", ".png", ".bmp", ".webp"];

/**
 * Pairs each input image of a batch with the file name upscayl-bin writes
 * for it in the output folder.
 *
 * Mirrors upscayl-bin's folder mode: the input images are processed in sorted
 * order and each output is named `<name without extension>.<format>`. When
 * two inputs share the same name without extension (e.g. `a.jpg` and
 * `a.png`), the later one is written as `<full name>.<format>` instead.
 *
 * @param inputFiles File names (not paths) found in the input folder.
 * @param format The output format, e.g. "png".
 * @returns Pairs of [input file name, output file name].
 */
export default function getBatchOutputFilenames(
  inputFiles: string[],
  format: string,
): [string, string][] {
  const removeExtension = (name: string) => {
    const dot = name.lastIndexOf(".");
    return dot === -1 ? name : name.substring(0, dot);
  };
  const isBatchInput = (name: string) => {
    const dot = name.lastIndexOf(".");
    return (
      dot > 0 &&
      BATCH_INPUT_EXTENSIONS.includes(name.substring(dot).toLowerCase())
    );
  };

  const pairs: [string, string][] = [];
  let lastNameWithoutExtension: string | undefined;
  for (const file of inputFiles.filter(isBatchInput).sort()) {
    const nameWithoutExtension = removeExtension(file);
    if (nameWithoutExtension === lastNameWithoutExtension) {
      pairs.push([file, `${file}.${format}`]);
    } else {
      lastNameWithoutExtension = nameWithoutExtension;
      pairs.push([file, `${nameWithoutExtension}.${format}`]);
    }
  }
  return pairs;
}
