// Keeps count of a device's buffers and textures, so that all of them can be given back.

/**
 * Starts tracking everything `dev` creates from now on, wherever in the code it is created.
 * Returns a function that destroys whatever has not been destroyed yet, and from then on whatever is still created,
 * by work that was waiting for a download or a compile when the dive ended.
 */
export function trackResources(dev: GPUDevice): () => void {
  const live = new Set<GPUBuffer | GPUTexture>();
  let over = false;
  const track = <T extends GPUBuffer | GPUTexture>(resource: T): T => {
    const destroy = resource.destroy.bind(resource);
    resource.destroy = () => {
      live.delete(resource);
      destroy();
    };
    live.add(resource);
    // not at once: whoever asked for it may be about to fill it
    if (over) queueMicrotask(() => resource.destroy());
    return resource;
  };
  const createBuffer = dev.createBuffer.bind(dev);
  const createTexture = dev.createTexture.bind(dev);
  dev.createBuffer = (d) => track(createBuffer(d));
  dev.createTexture = (d) => track(createTexture(d));
  return () => {
    over = true;
    for (const resource of [...live]) resource.destroy();
  };
}
