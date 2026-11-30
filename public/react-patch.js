if (typeof Node === 'function' && Node.prototype) {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function(child) {
    if (child.parentNode !== this) {
      if (console) console.warn('React DOM Patch: Cannot remove a child from a different parent', child, this);
      // Ensure the child is actually removed from the DOM
      if (child.parentNode) {
        child.parentNode.removeChild(child);
      }
      return child;
    }
    return originalRemoveChild.apply(this, arguments);
  };
  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function(newNode, referenceNode) {
    if (referenceNode && referenceNode.parentNode !== this) {
      if (console) console.warn('React DOM Patch: Cannot insert before a reference node from a different parent', referenceNode, this);
      // Fallback: append the node to this parent instead of silently failing
      return this.appendChild(newNode);
    }
    return originalInsertBefore.apply(this, arguments);
  };
}
