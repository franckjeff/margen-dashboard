import { uploadPicture } from "./pictures";

// A picture for a task's note or a design's changes, stored just before what it goes with is saved. One already stored is
// remembered, so trying again after a failure doesn't store it twice.
const storedPictures = new WeakMap<File, string>();
export async function storeTaskPicture(file: File, taskId: string) {
  const id = storedPictures.get(file) ?? (await uploadPicture(file, { task_id: taskId }));
  storedPictures.set(file, id);
  return id;
}
