if (typeof Node === 'function' && Node.prototype) {
  var originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function(child) {
    if (!child) return child;
    if (child.parentNode !== this) {
      if (child.parentNode) {
        try {
          return originalRemoveChild.call(child.parentNode, child);
        } catch (_) {
          return child;
        }
      }
      return child;
    }
    return originalRemoveChild.apply(this, arguments);
  };

  var originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function(newNode, referenceNode) {
    if (referenceNode && referenceNode.parentNode !== this) {
      try {
        return this.appendChild(newNode);
      } catch (_) {
        return newNode;
      }
    }
    return originalInsertBefore.apply(this, arguments);
  };
}
