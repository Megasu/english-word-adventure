import { queue, flush } from './_lib/store.js';

export default queue.handleNodeCallback(async (message, metadata) => {
  if (metadata.topicName !== 'english-rollup-v1' || !Number.isInteger(message?.hour)) return;
  if (!(await flush(35000))) throw new Error('More pending counts');
}, { retry: () => ({ afterSeconds: 90 }) });
