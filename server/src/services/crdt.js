class CRDT {
  static applyOperations(operations) {
    const chars = new Map();
    const deleted = new Set();

    for (const op of operations) {
      if (op.operation.type === 'insert') {
        chars.set(op.operation.position, op.operation.char);
      } else if (op.operation.type === 'delete') {
        deleted.add(op.operation.position);
      }
    }

    const sortedPositions = Array.from(chars.keys()).sort();
    let content = '';
    for (const pos of sortedPositions) {
      if (!deleted.has(pos)) {
        content += chars.get(pos);
      }
    }
    return content;
  }
}

module.exports = CRDT;
