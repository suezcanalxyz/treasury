export const log = (event, data = {}) => {
  const payload = {
    timestamp: new Date().toISOString(),
    event,
    ...data,
  };
  console.log(JSON.stringify(payload));
};
